import { scryptSync, timingSafeEqual } from "node:crypto";
import { createSessionToken } from "./authToken.ts";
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

type UserRow = {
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
    .from("users")
    .select("id, role, first_name, second_name, last_name, email, phone, password_hash");
  query = email ? query.eq("email", email) : query.eq("phone", phone);

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.log(`partner login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the account. Please try again." };
  }
  if (!data || data.role !== "shop_owner" || !passwordMatches(password, data.password_hash)) {
    return { error: "The partner email, mobile number, or password is not correct." };
  }

  const row = data as UserRow & { id: string; role: string };
  return {
    partner: {
      name: displayName(row) || "Partner",
      email: row.email,
      phone: row.phone,
    },
    token: createSessionToken(row.id, row.role),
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
    .from("users")
    .select("id, role, first_name, second_name, last_name, email, phone, password_hash")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error(`admin login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the admin account. Please try again." };
  }
  if (!data || data.role !== "admin" || !passwordMatches(password, data.password_hash)) {
    return { error: "The admin email or password is not correct." };
  }

  const row = data as UserRow & { id: string; role: string };
  return {
    admin: {
      name: displayName(row) || "Admin",
      email: row.email,
    },
    token: createSessionToken(row.id, row.role),
  };
}

function displayName(row: UserRow): string {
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
    .select("id, role, first_name, second_name, last_name, email, phone, password_hash");
  query = email ? query.eq("email", email) : query.eq("phone", phone);
  const { data, error } = await query.maybeSingle();
  if (error) {
    console.log(`login lookup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not look up the account. Run backend/sql/users-login.sql in Supabase, then try again." };
  }
  const row = data as (UserRow & { id: string; role: string }) | null;
  if (!row) {
    return { error: "No account matches that email or mobile number." };
  }
  if (row.role !== "customer" || !passwordMatches(password, row.password_hash)) {
    return { error: "That password does not match this account." };
  }
  return {
    customer: {
      name: displayName(row) || "Member",
      email: row.email,
      phone: row.phone,
    },
    token: createSessionToken(row.id, row.role),
  };
}
