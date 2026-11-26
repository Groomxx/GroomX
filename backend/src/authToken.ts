import { createHmac, timingSafeEqual } from "node:crypto";

export type AppSession = {
  userId: string;
  role: string;
  expiresAt: number;
};

const sessionLifetimeSeconds = 60 * 60 * 24;

function sessionSecret(): string {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    throw new Error("SUPABASE_SECRET_KEY is required to sign app sessions.");
  }
  return secret;
}

function signature(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function createSessionToken(userId: string, role: string): string {
  const session: AppSession = {
    userId,
    role,
    expiresAt: Math.floor(Date.now() / 1000) + sessionLifetimeSeconds,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function readSessionToken(token: string): AppSession | null {
  const [payload, suppliedSignature, extra] = token.split(".");
  if (!payload || !suppliedSignature || extra) {
    return null;
  }

  const expected = Buffer.from(signature(payload));
  const supplied = Buffer.from(suppliedSignature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return null;
  }

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (
    typeof value !== "object" ||
    value === null ||
    !("userId" in value) ||
    typeof value.userId !== "string" ||
    !("role" in value) ||
    typeof value.role !== "string" ||
    !("expiresAt" in value) ||
    typeof value.expiresAt !== "number" ||
    value.expiresAt <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }

  return value as AppSession;
}
