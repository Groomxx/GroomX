import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { API_URL } from "./api";
import { getSupabaseClient } from "./supabase";

export const GOOGLE_INTENDED_ROLE_KEY = "groomx-google-intended-role";

export type GoogleProfile = {
  email: string;
  name: string;
  avatarUrl: string | null;
};

export type GoogleResolution =
  | { status: "customer"; customer: { name: string; email: string; phone: string }; token: string }
  | { status: "partner"; partner: { name: string; email: string; phone: string }; token: string }
  | { status: "partner_pending"; partner: { name: string; email: string; phone: string }; token: string }
  | { status: "partner_onboarding"; partner: { name: string; email: string; phone: string }; token: string }
  | {
      status: "onboarding_required";
      profile: GoogleProfile;
      role: "customer" | "partner" | null;
    }
  | { status: "account_conflict"; error: string; credentialOnly: boolean };

export type GoogleRegistrationInput = {
  firstName: string;
  secondName?: string;
  lastName: string;
  phone: string;
};

export async function beginGoogleSignIn(): Promise<"redirecting" | "cancelled"> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Google Sign-In is not configured in this app build.");
  }

  const redirectTo =
    Platform.OS === "web"
      ? `${window.location.origin}/`
      : Linking.createURL("auth/callback");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) {
    throw error;
  }
  if (!data.url) {
    throw new Error("Google Sign-In did not return an authorization URL.");
  }

  if (Platform.OS === "web") {
    window.location.assign(data.url);
    return "redirecting";
  }

  const callback = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (callback.type === "cancel" || callback.type === "dismiss") {
    return "cancelled";
  }
  if (callback.type !== "success" || !callback.url) {
    throw new Error("Google Sign-In could not be completed.");
  }

  const callbackUrl = new URL(callback.url);
  const oauthError =
    callbackUrl.searchParams.get("error_description") ??
    callbackUrl.searchParams.get("error");
  if (oauthError) {
    if (callbackUrl.searchParams.get("error") === "access_denied") {
      return "cancelled";
    }
    throw new Error(oauthError);
  }
  const code = callbackUrl.searchParams.get("code");
  if (!code) {
    throw new Error("Google Sign-In returned no authorization code.");
  }
  const exchanged = await supabase.auth.exchangeCodeForSession(code);
  if (exchanged.error) {
    throw exchanged.error;
  }
  if (!exchanged.data.session) {
    throw new Error("Could not establish the Google session.");
  }
  return "redirecting";
}

export async function resolveGoogleAccount(
  accessToken: string,
  intendedRole?: "partner",
): Promise<GoogleResolution> {
  return postGoogleAuth<GoogleResolution>("/auth/google/resolve", {
    accessToken,
    intendedRole,
  });
}

export async function persistGoogleOnboardingRole(
  role: "customer" | "partner",
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Google Sign-In is not configured in this app build.");
  }
  const { error } = await supabase.auth.updateUser({
    data: { groomx_onboarding_role: role },
  });
  if (error) {
    throw new Error("Could not save your registration progress. Please try again.");
  }
}

export async function registerGoogleProfile(
  role: "customer",
  profile: GoogleRegistrationInput,
): Promise<{ role: "customer"; customer: { name: string; email: string; phone: string }; token: string }> {
  return postGoogleAuth("/auth/google/register", {
    accessToken: await getCurrentGoogleAccessToken(),
    role,
    ...profile,
  });
}

async function getCurrentGoogleAccessToken(): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Google Sign-In is not configured in this app build.");
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    throw new Error("Your Google session expired. Sign in again to continue.");
  }
  return data.session.access_token;
}

async function postGoogleAuth<T>(path: string, body: Record<string, string | undefined>): Promise<T> {
  const response = await fetch(`${API_URL.replace(/\/+$/, "")}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 404) {
    throw new Error(
      "Google Sign-In is temporarily unavailable. Please use email or mobile login.",
    );
  }
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? "Google Sign-In could not be completed.");
  }
  return payload;
}
