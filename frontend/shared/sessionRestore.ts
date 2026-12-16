import { apiRequest } from "./api";

export async function restoreBackendSession(
  accessToken: string,
  role: "customer" | "partner",
): Promise<string> {
  const result = await apiRequest<{ token?: string }>("/auth/session/restore", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ role }),
  }, {
    operation: "restore app sign-in",
    fallback: "Could not restore your sign-in. Please try again.",
  });
  if (!result.token) {
    throw new Error("Could not restore your sign-in. Please try again.");
  }
  return result.token;
}
