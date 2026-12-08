import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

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
  return createClient(supabaseUrl!.replace(/\/+$/, ""), supabasePublishableKey!.trim(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
