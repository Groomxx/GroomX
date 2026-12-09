import { Platform } from "react-native";
import { createClient, type SupabaseClient, type SupportedStorage } from "@supabase/supabase-js";
import { deleteSession, getSession, setSession } from "./sessionStorage";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;

export function getSupabaseConfigurationError(): string | null {
  if (!supabaseUrl?.trim()) {
    return "EXPO_PUBLIC_SUPABASE_URL is missing from this app build.";
  }
  if (!supabasePublishableKey?.trim()) {
    return "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or EXPO_PUBLIC_SUPABASE_ANON_KEY) is missing from this app build.";
  }
  try {
    const parsedUrl = new URL(supabaseUrl);
    if (parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
      return "EXPO_PUBLIC_SUPABASE_URL must be the project base URL, without /rest/v1 or another path.";
    }
  } catch {
    return "EXPO_PUBLIC_SUPABASE_URL is not a valid URL.";
  }
  return null;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (getSupabaseConfigurationError()) {
    return null;
  }
  if (client) {
    return client;
  }
  const storage: SupportedStorage = {
    getItem: (key) => getSession(key),
    setItem: (key, value) => setSession(key, value),
    removeItem: (key) => deleteSession(key),
  };
  client = createClient(supabaseUrl!.replace(/\/+$/, ""), supabasePublishableKey!.trim(), {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: Platform.OS === "web",
      storage,
    },
  });
  return client;
}
