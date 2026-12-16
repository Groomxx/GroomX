import { API_URL, apiRequest, getUserFacingError } from "../../../shared/api";
import { getSupabaseClient } from "../../../shared/supabase";

export { API_URL };

export type SignedInCustomer = {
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
  photoPath: string | null;
};

export type AccountNameUpdate = {
  firstName: string;
  secondName: string;
  lastName: string;
};

export type CustomerSession = {
  customer: SignedInCustomer;
  token: string;
};

export type SignupEmailVerification = {
  emailVerificationRequired: true;
  email: string;
};

export type SignupInput = {
  firstName: string;
  secondName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string;
};

export async function getCustomerAccountProfile(token: string): Promise<CustomerAccountProfile> {
  const payload = await apiRequest<{
    account?: CustomerAccountProfile;
  }>("/customer/account", {
    headers: { authorization: `Bearer ${token}` },
  }, {
    operation: "load customer account",
    fallback: "Could not load account details. Please try again.",
  });
  if (!payload.account) throw new Error("Could not load account details. Please try again.");
  return payload.account;
}

export async function updateCustomerAccountProfile(
  token: string,
  input: AccountNameUpdate,
): Promise<CustomerAccountProfile> {
  const payload = await apiRequest<{ account?: CustomerAccountProfile }>("/customer/account", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  }, {
    operation: "update customer profile",
    fallback: "Could not save your profile. Please try again.",
  });
  if (!payload.account) throw new Error("Could not save your profile. Please try again.");
  return payload.account;
}

export async function updateCustomerProfilePhoto(
  token: string,
  photoPath: string,
): Promise<CustomerAccountProfile> {
  const payload = await apiRequest<{ account?: CustomerAccountProfile }>("/customer/account/photo", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ photoPath }),
  }, {
    operation: "update customer profile photo",
    fallback: "Could not save your profile photo. Please try again.",
  });
  if (!payload.account) throw new Error("Could not save your profile photo. Please try again.");
  return payload.account;
}

export async function loginAccount(input: {
  email: string;
  phone: string;
  password: string;
}): Promise<CustomerSession | { error: string }> {
  try {
    const payload = await apiRequest<{
      customer?: SignedInCustomer;
      token?: string;
    }>("/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }, {
      operation: "customer login",
      fallback: "Could not log in. Please try again.",
    });
    if (!payload.customer || !payload.token) {
      return { error: "Could not log in. Please try again." };
    }
    if (payload.customer.email) {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return { error: "Secure sign-in is temporarily unavailable. Please try again later." };
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: payload.customer.email,
        password: input.password,
      });
      if (error) return { error: "Could not establish a secure sign-in session. Please try again." };
    }
    return { customer: payload.customer, token: payload.token };
  } catch (reason) {
    return { error: getUserFacingError(reason, "Could not log in. Please try again.") };
  }
}

export async function saveSignup(
  input: SignupInput,
): Promise<CustomerSession | SignupEmailVerification | { error: string }> {
  try {
    const payload = await apiRequest<{
      emailVerificationRequired?: boolean;
      email?: string;
      customer?: SignedInCustomer;
      token?: string;
    }>("/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }, {
      operation: "customer registration",
      fallback: "Could not save your account. Please try again.",
    });
    if (payload.emailVerificationRequired && payload.email) {
      return { emailVerificationRequired: true, email: payload.email };
    }
    if (!payload.customer || !payload.token) {
      return { error: "Could not save your account. Please try again." };
    }
    return { customer: payload.customer, token: payload.token };
  } catch (reason) {
    return { error: getUserFacingError(reason, "Could not save your account. Please try again.") };
  }
}
