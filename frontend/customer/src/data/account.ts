import { API_URL } from "../../../shared/api";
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
};

export type CustomerSession = {
  customer: SignedInCustomer;
  token: string;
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
  if (!API_URL) {
    throw new Error("Set EXPO_PUBLIC_API_URL to the deployed GroomX API address.");
  }

  const response = await fetch(`${API_URL.replace(/\/+$/, "")}/customer/account`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const payload = (await response.json()) as {
    error?: string;
    account?: CustomerAccountProfile;
  };
  if (!response.ok || !payload.account) {
    throw new Error(payload.error ?? "Could not load customer account details.");
  }
  return payload.account;
}

export async function loginAccount(input: {
  email: string;
  phone: string;
  password: string;
}): Promise<CustomerSession | { error: string }> {
  try {
    const response = await fetch(`${API_URL}/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const payload = (await response.json()) as {
      error?: string;
      customer?: SignedInCustomer;
      token?: string;
    };
    if (!response.ok || !payload.customer || !payload.token) {
      return { error: payload.error ?? "Could not log in." };
    }
    if (payload.customer.email) {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return { error: "Supabase Auth is not configured in this app build." };
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: payload.customer.email,
        password: input.password,
      });
      if (error) return { error: "Could not establish a secure sign-in session. Please try again." };
    }
    return { customer: payload.customer, token: payload.token };
  } catch {
    return { error: "The server is not running. In the backend folder, run npm start and leave it open." };
  }
}

export async function saveSignup(input: SignupInput): Promise<CustomerSession | { error: string }> {
  try {
    const response = await fetch(`${API_URL}/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const payload = (await response.json()) as {
      error?: string;
      customer?: SignedInCustomer;
      token?: string;
    };
    if (!response.ok || !payload.customer || !payload.token) {
      return { error: payload.error ?? "Could not save the account." };
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { error: "Supabase Auth is not configured in this app build." };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: payload.customer.email,
      password: input.password,
    });
    if (error) return { error: "Your account was created, but secure sign-in could not be established. Please log in." };
    return { customer: payload.customer, token: payload.token };
  } catch {
    return { error: "The server is not running. In the backend folder, run npm start and leave it open." };
  }
}
