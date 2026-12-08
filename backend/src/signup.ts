import { randomBytes, scryptSync } from "node:crypto";
import { supabase } from "./supabase.ts";

export type SignupBody = {
  firstName?: string;
  secondName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
  password?: string;
};

type SignupValues = {
  firstName: string;
  secondName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function passwordProblem(password: string, personal: string[]): string {
  if (password.length < 8) {
    return "Password needs at least 8 characters.";
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return "Password needs uppercase, lowercase, a number, and a symbol.";
  }
  const lower = password.toLowerCase();
  const used = personal.some((part) => part.length >= 3 && lower.includes(part.toLowerCase()));
  if (used) {
    return "Password must not include your name, email, or mobile number.";
  }
  return "";
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function prepareSignup(body: SignupBody): { values?: SignupValues; problem?: string } {
  const firstName = body.firstName?.trim() ?? "";
  const secondName = body.secondName?.trim() ?? "";
  const lastName = body.lastName?.trim() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const phone = (body.phone ?? "").replace(/\D/g, "");
  const password = body.password ?? "";

  if (firstName.length < 2) {
    return { problem: "Enter your first name." };
  }
  if (lastName.length < 2) {
    return { problem: "Enter your last name." };
  }
  if (phone.length < 10) {
    return { problem: "Enter a 10-digit mobile number." };
  }
  if (!emailPattern.test(email)) {
    return { problem: "Enter a valid email." };
  }
  const weak = passwordProblem(password, [firstName, secondName, lastName, email, phone]);
  if (weak) {
    return { problem: weak };
  }

  return {
    values: { firstName, secondName, lastName, phone, email, password },
  };
}

async function insertAccount(
  body: SignupBody,
  table: "users" | "partner_accounts",
): Promise<{ accountId: string | null; problem: string | null }> {
  const prepared = prepareSignup(body);
  if (!prepared.values) {
    return { accountId: null, problem: prepared.problem ?? "Check the signup details." };
  }

  const values = prepared.values;
  const { data, error } = await supabase
    .from(table)
    .insert({
      email: values.email,
      phone: values.phone,
      password_hash: hashPassword(values.password),
      is_verified: false,
      first_name: values.firstName,
      second_name: values.secondName.length > 0 ? values.secondName : null,
      last_name: values.lastName,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { accountId: null, problem: "An account with this email or mobile number already exists." };
    }
    console.log(`signup save failed: ${error.code ?? ""} ${error.message}`);
    return { accountId: null, problem: `Could not save the account. Check the ${table} table setup, then try again.` };
  }

  return { accountId: data.id, problem: null };
}

export async function createUser(
  body: SignupBody,
): Promise<{ accountId: string | null; problem: string | null }> {
  return insertAccount(body, "users");
}

export async function createPartnerUser(
  body: SignupBody,
): Promise<{ accountId: string | null; problem: string | null }> {
  return insertAccount(body, "partner_accounts");
}

export async function createGoogleCustomer(
  email: string,
  name: string,
): Promise<{ accountId: string | null; problem: string | null }> {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0]?.slice(0, 100) || "Google";
  const lastName = parts.slice(1).join(" ").slice(0, 100) || "Customer";

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const syntheticPhone = `97${randomBytes(4).readUInt32BE(0).toString().padStart(8, "0").slice(-8)}`;
    const passwordHash = hashPassword(randomBytes(32).toString("hex"));
    const { data, error } = await supabase
      .from("users")
      .insert({
        email,
        phone: syntheticPhone,
        password_hash: passwordHash,
        is_verified: true,
        first_name: firstName,
        second_name: null,
        last_name: lastName,
      })
      .select("id")
      .single();

    if (!error) {
      return { accountId: data.id, problem: null };
    }
    if (error.code === "23505") {
      continue;
    }
    console.log(`Google customer insert failed: ${error.code ?? ""} ${error.message}`);
    return { accountId: null, problem: "Could not create the Google customer account." };
  }

  return { accountId: null, problem: "Could not create a unique customer phone placeholder." };
}
