import { API_URL } from "../../../shared/api";

export { API_URL };

export type SignedInCustomer = {
  name: string;
  email: string;
  phone: string;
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
    return { customer: payload.customer, token: payload.token };
  } catch {
    return { error: "The server is not running. In the backend folder, run npm start and leave it open." };
  }
}
