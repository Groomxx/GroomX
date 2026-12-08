import { scryptSync, timingSafeEqual } from "node:crypto";
import { createSessionToken } from "./authToken.ts";
import { supabase } from "./supabase.ts";
import { createGoogleCustomer } from "./signup.ts";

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
  first_name: string | null;
  second_name: string | null;
  last_name: string | null;
  email: string;
  phone: string;
  password_hash: string;
};

export function passwordMatches(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) {
    return false;
  }
  const next = scryptSync(password, salt, 64);
  const saved = Buffer.from(hash, "hex");
  if (next.length !== saved.length) {
    return false;
  }
  return timingSafeEqual(next, saved);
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
  | { partner: LoggedInCustomer; token: string }
  | { error: string }
> {
  const email = body.email?.trim().toLowerCase() ?? "";
  const phone = (body.phone ?? "").replace(/\D/g, "");
  const password = body.password ?? "";
  if ((!email && phone.length < 10) || !password) {
    return { error: "Enter your email or mobile number and password." };
  }

  let query = supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone, password_hash");
  query = email ? query.eq("email", email) : query.eq("phone", phone);

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.log(`partner login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the partner account. Please try again." };
  }
  if (!data || !passwordMatches(password, data.password_hash)) {
    return { error: "The partner email, mobile number, or password is not correct." };
  }

  const row = data as AccountRow & { id: string };
  return {
    partner: {
      name: displayName(row) || "Partner",
      email: row.email,
      phone: row.phone,
    },
    token: createSessionToken(row.id, "shop_owner"),
  };
}

export async function findAdmin(body: LoginBody): Promise<
  | { admin: { name: string; email: string }; token: string }
  | { error: string }
> {
  const email = body.email?.trim().toLowerCase() ?? "";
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
  if (!data || !passwordMatches(password, data.password_hash)) {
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
  const email = body.email?.trim().toLowerCase() ?? "";
  const phone = (body.phone ?? "").replace(/\D/g, "");
  const password = body.password ?? "";
  if (!email && phone.length < 10) {
    return { error: "Enter your mobile number or email." };
  }
  if (!password) {
    return { error: "Enter your password." };
  }

  let query = supabase
    .from("users")
    .select("id, first_name, second_name, last_name, email, phone, password_hash");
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
  if (!passwordMatches(password, row.password_hash)) {
    return { error: "That password does not match this account." };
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

export async function findOrCreateGoogleCustomer(accessToken: string): Promise<
  { customer: LoggedInCustomer; token: string } | { error: string }
> {
  if (!accessToken) {
    return { error: "Google access verification failed." };
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return { error: "Google authentication could not be verified." };
  }
  const email = authData.user.email?.trim().toLowerCase();
  if (!email) {
    return { error: "Google did not provide an email address." };
  }

  const partnerResult = await supabase
    .from("partner_accounts")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (partnerResult.data) {
    return { error: "This email belongs to a salon partner account. Use partner login." };
  }

  const adminResult = await supabase
    .from("admin_accounts")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (adminResult.data) {
    return { error: "This email belongs to an admin account. Use admin login." };
  }

  const customerResult = await supabase
    .from("users")
    .select("id, first_name, second_name, last_name, email, phone")
    .eq("email", email)
    .maybeSingle();
  if (customerResult.error) {
    console.error(`Google customer lookup failed: ${customerResult.error.code ?? ""} ${customerResult.error.message}`);
    return { error: "Could not verify the GroomX customer account." };
  }

  let row = customerResult.data as (AccountRow & { id: string }) | null;
  if (!row) {
    const name =
      typeof authData.user.user_metadata?.full_name === "string"
        ? authData.user.user_metadata.full_name
        : typeof authData.user.user_metadata?.name === "string"
          ? authData.user.user_metadata.name
          : "Google Customer";
    const created = await createGoogleCustomer(email, name);
    if (!created.accountId) {
      return { error: created.problem ?? "Could not create the Google customer account." };
    }
    const createdResult = await supabase
      .from("users")
      .select("id, first_name, second_name, last_name, email, phone")
      .eq("id", created.accountId)
      .maybeSingle();
    row = createdResult.data as (AccountRow & { id: string }) | null;
  }

  if (!row) {
    return { error: "Could not load the GroomX customer account." };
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
