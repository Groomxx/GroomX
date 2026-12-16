import { Platform } from "react-native";
import * as Linking from "expo-linking";
import { apiRequest } from "../../../shared/api";
import { getSupabaseClient } from "../../../shared/supabase";

export async function requestAccountPasswordReset(email: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Password recovery is temporarily unavailable. Please try again later.");
  }

  const redirectTo = Platform.OS === "web" && typeof window !== "undefined"
    ? new URL("/auth/reset-password", window.location.origin).toString()
    : Linking.createURL("auth/reset-password");
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    console.error("Customer password reset email request failed:", {
      code: error.code ?? null,
      status: error.status ?? null,
      errorName: error.name,
    });
    throw new Error("Could not send reset instructions. Please try again later.");
  }
}

export async function updateAccountPassword(password: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Secure password updates are temporarily unavailable. Please try again later.");
  }
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error("Password update session lookup failed:", {
      code: error.code ?? null,
      status: error.status ?? null,
      errorName: error.name,
    });
    throw new Error("Could not check your secure password session. Please sign in again.");
  }
  if (!data.session) {
    throw new Error("Your password reset session has expired. Request a new reset email.");
  }

  await apiRequest<{ ok: boolean }>("/auth/password", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({ password }),
  }, {
    operation: "update customer password",
    fallback: "Could not update your password. Please try again.",
  });
}
