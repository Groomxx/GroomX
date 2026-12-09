import { supabase } from "./supabase.ts";

export async function sendSignupConfirmation(email: string): Promise<boolean> {
  const { error } = await supabase.auth.resend({ type: "signup", email });
  if (error) {
    console.error("Supabase signup verification email failed:", { code: error.code });
    return false;
  }
  return true;
}
