import { createSessionToken } from "./authToken.ts";
import { sendSignupConfirmation } from "./authEmail.ts";
import {
  normalizeGroomXEmail,
  normalizeIndianPhone,
  PARTNER_PENDING_MESSAGE,
} from "./identity.ts";
import { hashPassword, passwordMatches, passwordProblem } from "./passwords.ts";
import {
  parseCustomerProfilePhotoPath,
  parseProfileNameUpdate,
  type ProfileNameUpdate,
} from "./profileInputs.ts";
import { supabase } from "./supabase.ts";

export type LoginBody = {
  email?: string;
  phone?: string;
  password?: string;
};

export type LoggedInCustomer = {
  name: string;
  email: string;
  phone: string;
};

type AccountProfile = {
  id: string;
  firstName: string;
  secondName: string | null;
  lastName: string;
  email: string;
  phone: string;
  isVerified: boolean;
  createdAt: string;
};

export type PartnerAccountProfile = AccountProfile & {
  supabaseAuthUserId: string | null;
};

export type CustomerAccountProfile = AccountProfile & {
  photoPath: string | null;
};

export class AccountPasswordUpdateError extends Error {
  readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number,
  ) {
    super(message);
    this.name = "AccountPasswordUpdateError";
    this.statusCode = statusCode;
  }
}

type AccountRow = {
  id: string;
  first_name: string | null;
  second_name: string | null;
  last_name: string | null;
  email: string;
  phone: string;
  password_hash: string;
  supabase_auth_user_id: string | null;
  is_verified?: boolean;
};

async function ensureSupabaseAuthAccount(
  table: "users" | "partner_accounts",
  row: AccountRow,
  password: string,
): Promise<"verified" | "verification_required" | "verification_email_failed" | "failed"> {
  let authUserId = row.supabase_auth_user_id;
  if (!authUserId) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: row.email,
      password,
      email_confirm: false,
      user_metadata: {
        groomx_role: table === "users" ? "customer" : "partner",
      },
    });
    if (error || !data.user) {
      console.error("Supabase Auth account creation during login failed:", { code: error?.code });
      return "failed";
    }
    authUserId = data.user.id;
    const { data: linkedAccount, error: linkError } = await supabase
      .from(table)
      .update({
        supabase_auth_user_id: authUserId,
      })
      .eq("id", row.id)
      .is("supabase_auth_user_id", null)
      .select("id")
      .maybeSingle();
    if (linkError || !linkedAccount) {
      if (linkError) {
        console.error("Could not link Supabase Auth account during login:", { code: linkError.code });
      }
      await supabase.auth.admin.deleteUser(data.user.id);
      return "failed";
    }
  }

  const { data, error } = await supabase.auth.admin.getUserById(authUserId);
  if (error || !data.user || normalizeGroomXEmail(data.user.email ?? "") !== row.email) {
    console.error("Could not verify linked Supabase Auth account during login:", { code: error?.code });
    return "failed";
  }
  if (!data.user.email_confirmed_at) {
    return await sendSignupConfirmation(row.email) ? "verification_required" : "verification_email_failed";
  }
  return "verified";
}

function authAccountProblem(
  status: "verified" | "verification_required" | "verification_email_failed" | "failed",
): string | null {
  if (status === "verification_required") {
    return "Verify your email using the confirmation link before logging in.";
  }
  if (status === "verification_email_failed") {
    return "Your email is not verified, and a confirmation email could not be sent. Please try again later.";
  }
  if (status === "failed") {
    return "This account could not be linked to secure authentication.";
  }
  return null;
}

export async function getPartnerAccountProfile(userId: string): Promise<PartnerAccountProfile> {
  const { data, error } = await supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone, is_verified, created_at, supabase_auth_user_id")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error(`partner account lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new Error("Could not load partner account details.");
  }
  if (!data) {
    throw new Error("Partner account was not found.");
  }

  return {
    id: data.id,
    firstName: data.first_name,
    secondName: data.second_name,
    lastName: data.last_name,
    email: data.email,
    phone: data.phone,
    isVerified: data.is_verified,
    createdAt: data.created_at,
    supabaseAuthUserId: data.supabase_auth_user_id,
  };
}

export async function getCustomerAccountProfile(userId: string): Promise<CustomerAccountProfile> {
  const { data, error } = await supabase
    .from("users")
    .select("id, first_name, second_name, last_name, email, phone, is_verified, created_at, profile_photo_path")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error(`customer account lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new Error("Could not load customer account details.");
  }
  if (!data) {
    throw new Error("Customer account was not found.");
  }

  return {
    id: data.id,
    firstName: data.first_name,
    secondName: data.second_name,
    lastName: data.last_name,
    email: data.email,
    phone: data.phone,
    isVerified: data.is_verified,
    createdAt: data.created_at,
    photoPath: data.profile_photo_path,
  };
}

export async function getCustomerProfilePhotoSignedUrl(userId: string): Promise<string | null> {
  const account = await getCustomerAccountProfile(userId);
  if (!account.photoPath) {
    return null;
  }

  const parsed = parseCustomerProfilePhotoPath(userId, account.photoPath);
  if ("error" in parsed) {
    console.error("Stored customer profile photo path is invalid.");
    throw new Error("Could not load your profile photo.");
  }

  const { data, error } = await supabase.storage
    .from("customer-avatars")
    .createSignedUrl(parsed.value, 60 * 60 * 24);
  if (error || !data?.signedUrl) {
    console.error("Customer profile photo signing failed:", {
      code: error?.name ?? null,
      status: error?.status ?? null,
      statusCode: error?.statusCode ?? null,
    });
    throw new Error("Could not load your profile photo.");
  }
  return data.signedUrl;
}

async function saveProfileName(
  table: "users" | "partner_accounts",
  userId: string,
  input: ProfileNameUpdate,
): Promise<void> {
  const parsed = parseProfileNameUpdate(input);
  if ("error" in parsed) {
    throw new Error(parsed.error);
  }
  const { error, data } = await supabase
    .from(table)
    .update({
      first_name: parsed.value.firstName,
      second_name: parsed.value.secondName || null,
      last_name: parsed.value.lastName,
    })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("Profile name update failed:", { table, code: error?.code ?? null });
    throw new Error("Could not save your profile. Please try again.");
  }
}

export async function updateCustomerAccountProfile(
  userId: string,
  input: ProfileNameUpdate,
): Promise<CustomerAccountProfile> {
  await saveProfileName("users", userId, input);
  return getCustomerAccountProfile(userId);
}

export async function updateCustomerProfilePhotoPath(
  userId: string,
  value: unknown,
): Promise<CustomerAccountProfile> {
  const parsed = parseCustomerProfilePhotoPath(userId, value);
  if ("error" in parsed) {
    throw new Error(parsed.error);
  }
  const { error, data } = await supabase
    .from("users")
    .update({ profile_photo_path: parsed.value })
    .eq("id", userId)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("Customer profile photo path update failed:", { code: error?.code ?? null });
    throw new Error("Could not save your profile photo. Please try again.");
  }
  return getCustomerAccountProfile(userId);
}

export async function updateAccountPasswordFromAuthSession(
  accessToken: string,
  password: string,
): Promise<void> {
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  const authUser = authData.user;
  if (authError || !authUser?.email || !authUser.email_confirmed_at) {
    throw new AccountPasswordUpdateError("This password link is invalid or has expired. Request a new one.", 401);
  }

  const [customerResult, partnerResult] = await Promise.all([
    supabase
      .from("users")
      .select("id, email, first_name, second_name, last_name, phone, password_hash")
      .eq("supabase_auth_user_id", authUser.id)
      .maybeSingle(),
    supabase
      .from("partner_accounts")
      .select("id, email, first_name, second_name, last_name, phone, password_hash")
      .eq("supabase_auth_user_id", authUser.id)
      .maybeSingle(),
  ]);
  if (customerResult.error || partnerResult.error) {
    console.error("Account password lookup failed:", {
      customerCode: customerResult.error?.code ?? null,
      partnerCode: partnerResult.error?.code ?? null,
    });
    throw new AccountPasswordUpdateError("Could not update your password. Please try again.", 500);
  }
  const matches = [
    ...(customerResult.data ? [{ table: "users" as const, account: customerResult.data }] : []),
    ...(partnerResult.data ? [{ table: "partner_accounts" as const, account: partnerResult.data }] : []),
  ];
  if (
    matches.length !== 1 ||
    normalizeGroomXEmail(authUser.email) !== normalizeGroomXEmail(matches[0].account.email)
  ) {
    throw new AccountPasswordUpdateError("This signed-in account cannot update a GroomX password.", 403);
  }
  const { table, account } = matches[0];

  const weakPassword = passwordProblem(password, [
    account.first_name ?? "",
    account.second_name ?? "",
    account.last_name ?? "",
    account.email,
    account.phone,
  ]);
  if (weakPassword) {
    throw new AccountPasswordUpdateError(weakPassword, 400);
  }

  const nextPasswordHash = await hashPassword(password);
  const { data: updated, error: updateError } = await supabase
    .from(table)
    .update({ password_hash: nextPasswordHash })
    .eq("id", account.id)
    .eq("password_hash", account.password_hash)
    .select("id")
    .maybeSingle();
  if (updateError) {
    console.error("Account password hash update failed:", { table, code: updateError.code });
    throw new AccountPasswordUpdateError("Could not update your password. Please try again.", 500);
  }
  if (!updated) {
    throw new AccountPasswordUpdateError("Your account changed while saving. Please try again.", 409);
  }

  const { error: authUpdateError } = await supabase.auth.admin.updateUserById(authUser.id, { password });
  if (!authUpdateError) {
    return;
  }

  console.error("Supabase Auth password update failed:", { code: authUpdateError.code });
  const { data: restored, error: rollbackError } = await supabase
    .from(table)
    .update({ password_hash: account.password_hash })
    .eq("id", account.id)
    .eq("password_hash", nextPasswordHash)
    .select("id")
    .maybeSingle();
  if (rollbackError || !restored) {
    console.error("Account password hash rollback failed:", { table, code: rollbackError?.code ?? null });
    throw new AccountPasswordUpdateError(
      "Password saving did not complete. Please contact GroomX support before trying to log in.",
      500,
    );
  }
  throw new AccountPasswordUpdateError("Could not update your password. Please try again.", 500);
}

export async function updatePartnerAccountProfile(
  userId: string,
  input: ProfileNameUpdate,
): Promise<PartnerAccountProfile> {
  await saveProfileName("partner_accounts", userId, input);
  return getPartnerAccountProfile(userId);
}

export async function findPartner(body: LoginBody): Promise<
  | { partner: LoggedInCustomer; token: string; onboarding: boolean }
  | { error: string }
> {
  const email = normalizeGroomXEmail(body.email ?? "");
  const phone = normalizeIndianPhone(body.phone ?? "");
  const password = body.password ?? "";
  if ((!email && phone.length < 10) || !password) {
    return { error: "Enter your email or mobile number and password." };
  }

  let query = supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone, password_hash, supabase_auth_user_id, is_verified");
  query = email ? query.eq("email", email) : query.eq("phone", phone);

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.log(`partner login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the partner account. Please try again." };
  }
  if (!data || !(await passwordMatches(password, data.password_hash))) {
    return { error: "The partner email, mobile number, or password is not correct." };
  }

  const row = data as AccountRow & { id: string };
  const authStatus = await ensureSupabaseAuthAccount("partner_accounts", row, password);
  const authProblem = authAccountProblem(authStatus);
  if (authProblem) {
    return { error: authProblem };
  }

  if (!row.is_verified) {
    const { count, error: shopError } = await supabase
      .from("partner_shops")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", row.id);
    if (shopError) {
      console.error(`partner onboarding lookup failed: ${shopError.code ?? ""} ${shopError.message}`);
      return { error: "Could not check the Partner registration status. Please try again." };
    }
    if ((count ?? 0) > 0) {
      return {
        partner: {
          name: displayName(row) || "Partner",
          email: row.email,
          phone: row.phone,
        },
        token: createSessionToken(row.id, "shop_owner"),
        onboarding: true,
      };
    }
  }
  return {
    partner: {
      name: displayName(row) || "Partner",
      email: row.email,
      phone: row.phone,
    },
    token: createSessionToken(row.id, "shop_owner"),
    onboarding: !row.is_verified,
  };
}

export async function findAdmin(body: LoginBody): Promise<
  | { admin: { name: string; email: string }; token: string }
  | { error: string }
> {
  const email = normalizeGroomXEmail(body.email ?? "");
  const password = body.password ?? "";
  if (!email || !password) {
    return { error: "Enter your admin email and password." };
  }

  const { data, error } = await supabase
    .from("admin_accounts")
    .select("id, first_name, second_name, last_name, email, phone, password_hash")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error(`admin login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the admin account. Check the admin_accounts table setup, then try again." };
  }
  if (!data || !(await passwordMatches(password, data.password_hash))) {
    return { error: "The admin email or password is not correct." };
  }

  const row = data as AccountRow & { id: string };
  return {
    admin: {
      name: displayName(row) || "Admin",
      email: row.email,
    },
    token: createSessionToken(row.id, "admin"),
  };
}

function displayName(row: AccountRow): string {
  return [row.first_name, row.second_name, row.last_name]
    .map((part) => part?.trim() ?? "")
    .filter((part) => part.length > 0)
    .join(" ");
}

export async function findCustomer(body: LoginBody): Promise<
  { customer: LoggedInCustomer; token: string } | { error: string }
> {
  const email = normalizeGroomXEmail(body.email ?? "");
  const phone = normalizeIndianPhone(body.phone ?? "");
  const password = body.password ?? "";
  if (!email && phone.length < 10) {
    return { error: "Enter your mobile number or email." };
  }
  if (!password) {
    return { error: "Enter your password." };
  }

  let query = supabase
    .from("users")
    .select("id, first_name, second_name, last_name, email, phone, password_hash, supabase_auth_user_id");
  query = email ? query.eq("email", email) : query.eq("phone", phone);
  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error("Customer login lookup failed:", { code: error.code ?? null });
    return { error: "Could not check your account. Please try again." };
  }
  const row = data as (AccountRow & { id: string }) | null;
  if (!row) {
    return { error: "No account matches that email or mobile number." };
  }
  if (!(await passwordMatches(password, row.password_hash))) {
    return { error: "That password does not match this account." };
  }
  const authStatus = await ensureSupabaseAuthAccount("users", row, password);
  const authProblem = authAccountProblem(authStatus);
  if (authProblem) {
    return { error: authProblem };
  }
  return {
    customer: {
      name: displayName(row) || "Member",
      email: row.email,
      phone: row.phone,
    },
    token: createSessionToken(row.id, "customer"),
  };
}

export async function restoreAppSession(
  accessToken: string,
  role: "customer" | "partner",
): Promise<{ token: string } | null> {
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user || !authData.user.email_confirmed_at) {
    return null;
  }

  const table = role === "customer" ? "users" : "partner_accounts";
  const { data: account, error } = await supabase
    .from(table)
    .select("id, email, supabase_auth_user_id")
    .eq("supabase_auth_user_id", authData.user.id)
    .maybeSingle();
  if (error) {
    console.error("Could not restore a signed-in account:", { code: error.code });
    throw new Error("Could not restore your sign-in. Please try again.");
  }
  if (
    !account ||
    account.supabase_auth_user_id !== authData.user.id ||
    normalizeGroomXEmail(account.email) !== normalizeGroomXEmail(authData.user.email ?? "")
  ) {
    return null;
  }

  return {
    token: createSessionToken(account.id, role === "customer" ? "customer" : "shop_owner"),
  };
}
