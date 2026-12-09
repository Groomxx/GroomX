import { sendSignupConfirmation } from "./authEmail.ts";
import { hashPassword } from "./passwords.ts";
import { supabase } from "./supabase.ts";
import { normalizeGroomXEmail, normalizeIndianPhone } from "./identity.ts";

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

type SignupResult = {
  accountId: string | null;
  problem: string | null;
  emailVerificationRequired?: boolean;
  email?: string;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const indianPhonePattern = /^[6-9]\d{9}$/;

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
function prepareSignup(body: SignupBody): { values?: SignupValues; problem?: string } {
  const firstName = body.firstName?.trim() ?? "";
  const secondName = body.secondName?.trim() ?? "";
  const lastName = body.lastName?.trim() ?? "";
  const email = normalizeGroomXEmail(body.email ?? "");
  const phone = normalizeIndianPhone(body.phone ?? "");
  const password = body.password ?? "";

  if (firstName.length < 2) {
    return { problem: "Enter your first name." };
  }
  if (lastName.length < 2) {
    return { problem: "Enter your last name." };
  }
  if (!indianPhonePattern.test(phone)) {
    return { problem: "Enter a valid 10-digit Indian mobile number." };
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
): Promise<SignupResult> {
  const prepared = prepareSignup(body);
  if (!prepared.values) {
    return { accountId: null, problem: prepared.problem ?? "Check the signup details." };
  }

  const values = prepared.values;
  const [customerEmail, partnerEmail, customerPhone, partnerPhone] = await Promise.all([
    supabase.from("users").select("id").ilike("email", values.email).maybeSingle(),
    supabase.from("partner_accounts").select("id").ilike("email", values.email).maybeSingle(),
    supabase.from("users").select("id").eq("phone", values.phone).maybeSingle(),
    supabase.from("partner_accounts").select("id").eq("phone", values.phone).maybeSingle(),
  ]);
  if ([customerEmail, partnerEmail, customerPhone, partnerPhone].some((result) => result.error)) {
    console.error("Could not check account email and phone uniqueness before signup.");
    return { accountId: null, problem: "Could not verify these account details. Please try again." };
  }
  if (customerEmail.data || partnerEmail.data) {
    const existingRole = partnerEmail.data ? "Partner" : "Customer";
    return {
      accountId: null,
      problem: table === (partnerEmail.data ? "partner_accounts" : "users")
        ? `This email address is already registered as a ${existingRole}. Please log in instead.`
        : `This email is already registered as a ${existingRole}. Please log in using that account.`,
    };
  }
  if (customerPhone.data || partnerPhone.data) {
    return { accountId: null, problem: "This phone number is already associated with an account." };
  }

  const passwordHash = await hashPassword(values.password);
  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email: values.email,
    password: values.password,
    email_confirm: false,
    user_metadata: {
      groomx_role: table === "users" ? "customer" : "partner",
      first_name: values.firstName,
      last_name: values.lastName,
    },
  });
  if (authError || !authData.user) {
    if (authError?.code === "email_exists" || authError?.message.toLowerCase().includes("already registered")) {
      return {
        accountId: null,
        problem: "This email address is already registered with GroomX sign-in. Please log in or continue with Google.",
      };
    }
    console.error(`Supabase Auth account creation failed: ${authError?.code ?? ""} ${authError?.message ?? ""}`);
    return { accountId: null, problem: "Could not create the authentication account. Please try again." };
  }

  const { data, error } = await supabase
    .from(table)
    .insert({
      email: values.email,
      phone: values.phone,
      password_hash: passwordHash,
      is_verified: false,
      first_name: values.firstName,
      second_name: values.secondName.length > 0 ? values.secondName : null,
      last_name: values.lastName,
      supabase_auth_user_id: authData.user.id,
      google_linked_at: null,
    })
    .select("id")
    .single();

  if (error) {
    const { error: cleanupError } = await supabase.auth.admin.deleteUser(authData.user.id);
    if (cleanupError) {
      console.error(`Could not clean up Auth user after failed profile registration: ${cleanupError.message}`);
      return { accountId: null, problem: "Registration could not be completed. Contact support before trying again." };
    }
    if (error.code === "23505") {
      if (error.message.toLowerCase().includes("phone")) {
        return { accountId: null, problem: "This phone number is already associated with an account." };
      }
      if (error.message.toLowerCase().includes("email")) {
        return { accountId: null, problem: "This email address is already associated with an account." };
      }
      return { accountId: null, problem: "An account with this email or mobile number already exists." };
    }
    console.log(`signup save failed: ${error.code ?? ""} ${error.message}`);
    return { accountId: null, problem: `Could not save the account. Check the ${table} table setup, then try again.` };
  }

  if (!await sendSignupConfirmation(values.email)) {
    const { error: accountCleanupError } = await supabase.from(table).delete().eq("id", data.id);
    const { error: authCleanupError } = await supabase.auth.admin.deleteUser(authData.user.id);
    if (accountCleanupError || authCleanupError) {
      console.error("Could not clean up signup after verification email failure:", {
        accountCode: accountCleanupError?.code,
        authCode: authCleanupError?.code,
      });
      return {
        accountId: null,
        problem: "Registration could not be completed. Contact support before trying again.",
      };
    }
    return { accountId: null, problem: "Could not send a verification email. Please try again." };
  }

  return {
    accountId: data.id,
    problem: null,
    emailVerificationRequired: true,
    email: values.email,
  };
}

export async function createUser(
  body: SignupBody,
): Promise<SignupResult> {
  return insertAccount(body, "users");
}

export async function createPartnerUser(
  body: SignupBody,
): Promise<SignupResult> {
  return insertAccount(body, "partner_accounts");
}
