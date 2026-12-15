import { randomBytes, scryptSync } from "node:crypto";
import { createSessionToken } from "./authToken.ts";
import { normalizeGroomXEmail, normalizeIndianPhone } from "./identity.ts";
import {
  createShopApplication,
  normalizeShopApplicationBody,
  type PartnerShop,
  type ShopApplicationBody,
} from "./partner.ts";
import { supabase } from "./supabase.ts";

type GoogleAuthUser = {
  id: string;
  email: string;
  email_confirmed_at: string;
  app_metadata: { provider?: string; providers?: string[] };
  user_metadata: Record<string, unknown>;
};

type ProfileRow = {
  id: string;
  first_name: string;
  second_name: string | null;
  last_name: string;
  email: string;
  phone: string;
  supabase_auth_user_id?: string | null;
  is_verified: boolean;
};

type GoogleProfileInput = {
  firstName: string;
  secondName?: string;
  lastName: string;
  phone: string;
};

export type GoogleResolution =
  | { status: "customer"; customer: { name: string; email: string; phone: string }; token: string }
  | { status: "partner"; partner: { name: string; email: string; phone: string }; token: string }
  | { status: "partner_pending"; partner: { name: string; email: string; phone: string }; token: string }
  | { status: "partner_onboarding"; partner: { name: string; email: string; phone: string }; token: string }
  | {
      status: "onboarding_required";
      profile: { email: string; name: string; avatarUrl: string | null };
      role: "customer" | "partner" | null;
    }
  | { status: "account_conflict"; error: string; credentialOnly: boolean };

function displayName(row: ProfileRow): string {
  return [row.first_name, row.second_name, row.last_name]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ");
}

function googleName(user: GoogleAuthUser): string {
  const metadataName =
    user.user_metadata.full_name ??
    user.user_metadata.name ??
    [user.user_metadata.given_name, user.user_metadata.family_name].filter(Boolean).join(" ");
  return typeof metadataName === "string" && metadataName.trim()
    ? metadataName.trim()
    : user.email.split("@")[0];
}

function randomPasswordHash(): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(randomBytes(32).toString("hex"), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function getVerifiedGoogleUser(accessToken: string): Promise<GoogleAuthUser> {
  if (!accessToken) {
    throw new Error("Google authentication could not be verified.");
  }
  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    throw new Error("Google authentication could not be verified.");
  }
  const user = data.user as GoogleAuthUser;
  const providers = user.app_metadata.providers ?? [];
  if (
    (user.app_metadata.provider !== "google" && !providers.includes("google")) ||
    !user.email_confirmed_at ||
    !user.email
  ) {
    throw new Error("A verified Google account is required.");
  }
  return { ...user, email: normalizeGroomXEmail(user.email) };
}

async function isAdminEmail(email: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("admin_accounts")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (error) {
    throw new Error("Could not verify the account role.");
  }
  return Boolean(data);
}

async function getProfileByAuthId(table: "users" | "partner_accounts", userId: string) {
  return supabase
    .from(table)
    .select("id, first_name, second_name, last_name, email, phone, supabase_auth_user_id, is_verified")
    .eq("supabase_auth_user_id", userId)
    .maybeSingle();
}

async function getProfileByEmail(table: "users" | "partner_accounts", email: string) {
  return supabase
    .from(table)
    .select("id, first_name, second_name, last_name, email, phone, supabase_auth_user_id, is_verified")
    .ilike("email", email)
    .maybeSingle();
}

async function linkExistingProfile(
  table: "users" | "partner_accounts",
  profile: ProfileRow,
  userId: string,
): Promise<ProfileRow | null> {
  if (profile.supabase_auth_user_id === userId) {
    return profile;
  }
  if (profile.supabase_auth_user_id) {
    return null;
  }

  const { data, error } = await supabase
    .from(table)
    .update({
      supabase_auth_user_id: userId,
      google_linked_at: new Date().toISOString(),
      ...(table === "users" ? { is_verified: true } : {}),
    })
    .eq("id", profile.id)
    .is("supabase_auth_user_id", null)
    .select("id, first_name, second_name, last_name, email, phone, supabase_auth_user_id, is_verified")
    .maybeSingle();

  if (error) {
    throw new Error("Could not securely link the Google account to the existing profile.");
  }
  if (data) {
    return data as ProfileRow;
  }

  const linked = await getProfileByAuthId(table, userId);
  if (linked.error) {
    throw new Error("Could not verify the linked GroomX profile.");
  }
  return linked.data?.id === profile.id ? linked.data as ProfileRow : null;
}

function customerResponse(row: ProfileRow) {
  return {
    status: "customer" as const,
    customer: { name: displayName(row) || "Member", email: row.email, phone: row.phone },
    token: createSessionToken(row.id, "customer"),
  };
}

function customerRegistrationResponse(row: ProfileRow) {
  const result = customerResponse(row);
  return { role: "customer" as const, customer: result.customer, token: result.token };
}

function partnerResponse(row: ProfileRow) {
  return {
    status: "partner" as const,
    partner: { name: displayName(row) || "Partner", email: row.email, phone: row.phone },
    token: createSessionToken(row.id, "shop_owner"),
  };
}

async function resolvePartnerProfile(row: ProfileRow): Promise<GoogleResolution> {
  if (row.is_verified) {
    return partnerResponse(row);
  }

  const { count, error } = await supabase
    .from("partner_shops")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", row.id);
  if (error) {
    throw new Error("Could not check the Partner registration status.");
  }
  const partner = {
    name: displayName(row) || "Partner",
    email: row.email,
    phone: row.phone,
  };
  return (count ?? 0) === 0
    ? {
        status: "partner_onboarding",
        partner,
        token: createSessionToken(row.id, "shop_owner"),
      }
    : {
        status: "partner_pending",
        partner,
        token: createSessionToken(row.id, "shop_owner"),
      };
}

async function setGoogleOnboardingRole(
  userId: string,
  role: "partner",
  currentMetadata: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase.auth.admin.updateUserById(userId, {
    user_metadata: { ...currentMetadata, groomx_onboarding_role: role },
  });
  if (error) {
    throw new Error("Could not preserve your Partner registration intent.");
  }
}

export async function resolveGoogleAccount(
  accessToken: string,
  intendedRole?: "partner",
): Promise<GoogleResolution> {
  const user = await getVerifiedGoogleUser(accessToken);
  if (await isAdminEmail(user.email)) {
    return {
      status: "account_conflict",
      error: "Admin accounts must continue using the existing credential-based login.",
      credentialOnly: true,
    };
  }

  const [customer, partner] = await Promise.all([
    getProfileByAuthId("users", user.id),
    getProfileByAuthId("partner_accounts", user.id),
  ]);
  if (customer.error || partner.error) {
    throw new Error("Could not load the GroomX account profile.");
  }
  if (customer.data && partner.data) {
    return {
      status: "account_conflict",
      error: "This Google account is linked to conflicting GroomX roles. Contact support.",
      credentialOnly: false,
    };
  }
  if (customer.data) {
    if (intendedRole === "partner") {
      return {
        status: "account_conflict",
        error: "This Google account is already registered as a customer. Log in with the customer account instead.",
        credentialOnly: false,
      };
    }
    return customerResponse(customer.data as ProfileRow);
  }
  if (partner.data) {
    if (intendedRole === "partner") {
      await setGoogleOnboardingRole(user.id, "partner", user.user_metadata);
    }
    return resolvePartnerProfile(partner.data as ProfileRow);
  }

  const [customerByEmail, partnerByEmail] = await Promise.all([
    getProfileByEmail("users", user.email),
    getProfileByEmail("partner_accounts", user.email),
  ]);
  if (customerByEmail.error || partnerByEmail.error) {
    throw new Error("Could not check for an existing GroomX account.");
  }
  if (customerByEmail.data && partnerByEmail.data) {
    return {
      status: "account_conflict",
      error: "This email is attached to more than one GroomX role. Contact support before continuing.",
      credentialOnly: false,
    };
  }
  if (customerByEmail.data) {
    if (intendedRole === "partner") {
      return {
        status: "account_conflict",
        error: "This email is already registered as a customer. Log in with the customer account instead.",
        credentialOnly: false,
      };
    }
    const linked = await linkExistingProfile("users", customerByEmail.data as ProfileRow, user.id);
    if (!linked) {
      return {
        status: "account_conflict",
        error: "This customer profile is already linked to another sign-in. Contact support.",
        credentialOnly: false,
      };
    }
    return customerResponse(linked);
  }
  if (partnerByEmail.data) {
    const linked = await linkExistingProfile("partner_accounts", partnerByEmail.data as ProfileRow, user.id);
    if (!linked) {
      return {
        status: "account_conflict",
        error: "This partner profile is already linked to another sign-in. Contact support.",
        credentialOnly: false,
      };
    }
    if (intendedRole === "partner") {
      await setGoogleOnboardingRole(user.id, "partner", user.user_metadata);
    }
    return resolvePartnerProfile(linked);
  }

  if (intendedRole === "partner") {
    await setGoogleOnboardingRole(user.id, "partner", user.user_metadata);
  }
  const picture = user.user_metadata.picture ?? user.user_metadata.avatar_url;
  return {
    status: "onboarding_required",
    profile: {
      email: user.email,
      name: googleName(user),
      avatarUrl: typeof picture === "string" ? picture : null,
    },
    role:
      intendedRole ??
      (user.user_metadata.groomx_onboarding_role === "customer" ||
      user.user_metadata.groomx_onboarding_role === "partner"
        ? user.user_metadata.groomx_onboarding_role
        : null),
  };
}

export async function registerGoogleProfile(
  accessToken: string,
  input: GoogleProfileInput,
): Promise<{ role: "customer"; customer: { name: string; email: string; phone: string }; token: string }> {
  const user = await getVerifiedGoogleUser(accessToken);
  if (await isAdminEmail(user.email)) {
    throw new Error("Admin accounts cannot use Google Sign-In.");
  }

  const firstName = input.firstName.trim();
  const secondName = input.secondName?.trim() ?? "";
  const lastName = input.lastName.trim();
  const phone = normalizeIndianPhone(input.phone);
  if (firstName.length < 2 || lastName.length < 2 || !/^[6-9]\d{9}$/.test(phone)) {
    throw new Error("Enter your first name, last name, and a valid 10-digit Indian mobile number.");
  }

  const [customer, partner] = await Promise.all([
    getProfileByAuthId("users", user.id),
    getProfileByAuthId("partner_accounts", user.id),
  ]);
  if (customer.error || partner.error) {
    throw new Error("Could not check for an existing GroomX account.");
  }
  if (customer.data && partner.data) {
    throw new Error("This Google account has conflicting GroomX roles. Contact support.");
  }
  if (customer.data) {
    return customerRegistrationResponse(customer.data as ProfileRow);
  }
  if (partner.data) {
    throw new Error("This Google account already has a Partner profile. Continue to your shop application.");
  }

  const [customerByEmail, partnerByEmail] = await Promise.all([
    getProfileByEmail("users", user.email),
    getProfileByEmail("partner_accounts", user.email),
  ]);
  if (customerByEmail.error || partnerByEmail.error) {
    throw new Error("Could not check for an existing GroomX account.");
  }
  if (customerByEmail.data && partnerByEmail.data) {
    throw new Error("This email is attached to more than one GroomX role. Contact support.");
  }
  if (partnerByEmail.data) {
    throw new Error("This Google account already has a Partner profile. Continue to your shop application.");
  }
  if (customerByEmail.data) {
    const linked = await linkExistingProfile("users", customerByEmail.data as ProfileRow, user.id);
    if (!linked) {
      throw new Error("This GroomX profile is already linked to another sign-in. Contact support.");
    }
    return customerRegistrationResponse(linked);
  }

  const { data, error } = await supabase
    .from("users")
    .insert({
      email: user.email,
      phone,
      password_hash: randomPasswordHash(),
      is_verified: true,
      first_name: firstName,
      second_name: secondName || null,
      last_name: lastName,
      supabase_auth_user_id: user.id,
      google_linked_at: new Date().toISOString(),
    })
    .select("id, first_name, second_name, last_name, email, phone")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      const createdCustomer = await getProfileByAuthId("users", user.id);
      if (createdCustomer.data) {
        return customerRegistrationResponse(createdCustomer.data as ProfileRow);
      }
      throw new Error("An account already uses this email or phone number. Check the details and retry.");
    }
    console.error(`Google customer registration failed: ${error?.code ?? ""} ${error?.message ?? ""}`);
    throw new Error("Could not save your GroomX profile. Please try again.");
  }

  return customerRegistrationResponse(data as ProfileRow);
}

export async function submitGooglePartnerShop(
  accessToken: string,
  body: ShopApplicationBody,
): Promise<{
  token: string;
  partner: { name: string; email: string; phone: string };
  shop: PartnerShop;
}> {
  const user = await getVerifiedGoogleUser(accessToken);
  if (await isAdminEmail(user.email)) {
    throw new Error("Admin accounts cannot submit Partner applications.");
  }

  const normalizedApplication = normalizeShopApplicationBody(body);
  if ("error" in normalizedApplication) {
    throw new Error(normalizedApplication.error);
  }
  const application = normalizedApplication.application;
  const [customerById, partnerById] = await Promise.all([
    getProfileByAuthId("users", user.id),
    getProfileByAuthId("partner_accounts", user.id),
  ]);
  if (customerById.error || partnerById.error) {
    throw new Error("Could not verify the authenticated GroomX profile.");
  }
  if (customerById.data && partnerById.data) {
    throw new Error("This Google account has conflicting GroomX roles. Contact support.");
  }
  if (customerById.data) {
    throw new Error("This Google account is already registered as a customer.");
  }

  let partner = partnerById.data as ProfileRow | null;
  let createdPartner = false;
  if (!partner) {
    if (user.user_metadata.groomx_onboarding_role !== "partner") {
      throw new Error("Partner registration intent could not be verified. Start from Become a Partner.");
    }
    const [customerByEmail, partnerByEmail] = await Promise.all([
      getProfileByEmail("users", user.email),
      getProfileByEmail("partner_accounts", user.email),
    ]);
    if (customerByEmail.error || partnerByEmail.error) {
      throw new Error("Could not check for an existing GroomX account.");
    }
    if (customerByEmail.data) {
      throw new Error("This email already belongs to a customer account.");
    }
    if (partnerByEmail.data) {
      partner = await linkExistingProfile(
        "partner_accounts",
        partnerByEmail.data as ProfileRow,
        user.id,
      );
      if (!partner) {
        throw new Error("This Partner profile is linked to another sign-in.");
      }
    } else {
      const nameParts = googleName(user).split(/\s+/).filter(Boolean);
      const firstName = nameParts.shift() ?? user.email.split("@")[0];
      const secondName = nameParts.length > 1 ? nameParts.slice(0, -1).join(" ") : null;
      const lastName = nameParts.length > 0 ? nameParts[nameParts.length - 1] : "";
      const { data, error } = await supabase
        .from("partner_accounts")
        .insert({
          email: user.email,
          phone: application.phone,
          password_hash: randomPasswordHash(),
          is_verified: false,
          first_name: firstName,
          second_name: secondName,
          last_name: lastName,
          supabase_auth_user_id: user.id,
          google_linked_at: new Date().toISOString(),
        })
        .select("id, first_name, second_name, last_name, email, phone, supabase_auth_user_id, is_verified")
        .maybeSingle();

      if (error || !data) {
        const concurrent = await getProfileByAuthId("partner_accounts", user.id);
        if (concurrent.error || !concurrent.data) {
          if (error?.code === "23505") {
            throw new Error("An account already uses this email or phone number.");
          }
          console.error(`Google Partner initialization failed: ${error?.code ?? ""} ${error?.message ?? ""}`);
          throw new Error("Could not initialize the Partner application. Please retry.");
        }
        partner = concurrent.data as ProfileRow;
      } else {
        partner = data as ProfileRow;
        createdPartner = true;
      }
    }
  }

  if (normalizeIndianPhone(partner.phone) !== application.phone) {
    throw new Error("The shop contact number must match your Partner account phone number.");
  }

  const result = await createShopApplication(partner.id, body);
  if ("error" in result) {
    if (createdPartner) {
      const { count, error: countError } = await supabase
        .from("partner_shops")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", partner.id);
      if (!countError && (count ?? 0) === 0) {
        const { error: cleanupError } = await supabase
          .from("partner_accounts")
          .delete()
          .eq("id", partner.id)
          .eq("supabase_auth_user_id", user.id)
          .eq("is_verified", false);
        if (cleanupError) {
          console.error(`Unsubmitted Partner account cleanup failed: ${cleanupError.message}`);
        }
      }
    }
    throw new Error(result.error);
  }

  return {
    token: createSessionToken(partner.id, "shop_owner"),
    partner: {
      name: displayName(partner) || "Partner",
      email: partner.email,
      phone: partner.phone,
    },
    shop: result.shop,
  };
}
