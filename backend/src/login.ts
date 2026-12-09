import { createSessionToken } from "./authToken.ts";
import { sendSignupConfirmation } from "./authEmail.ts";
import {
  normalizeGroomXEmail,
  normalizeIndianPhone,
  PARTNER_PENDING_MESSAGE,
} from "./identity.ts";
import { passwordMatches } from "./passwords.ts";
import { supabase } from "./supabase.ts";

export type LoginBody = {
  email?: string;
  phone?: string;
  password?: string;
};

export type PartnerAccountProfile = CustomerAccountProfile & {
  supabaseAuthUserId: string | null;
};

export type LoggedInCustomer = {
  name: string;
  email: string;
  phone: string;
};

export type CustomerAccountProfile = {
  id: string;
  firstName: string;
  secondName: string | null;
  lastName: string;
  email: string;
  phone: string;
  isVerified: boolean;
  createdAt: string;
};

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
    .select("id, first_name, second_name, last_name, email, phone, is_verified, created_at")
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
  };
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
    console.log(`login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the account. Run backend/sql/users-login.sql in Supabase, then try again." };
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
