import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const passwordHashBytes = 64;

export function passwordProblem(password: string, personal: string[]): string {
  if (password.length < 8) {
    return "Password needs at least 8 characters.";
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return "Password needs uppercase, lowercase, a number, and a symbol.";
  }
  const lower = password.toLowerCase();
  if (personal.some((part) => part.length >= 3 && lower.includes(part.toLowerCase()))) {
    return "Password must not include your name, email, or mobile number.";
  }
  return "";
}

function derivePasswordHash(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, passwordHashBytes, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = await derivePasswordHash(password, salt);
  return `${salt}:${hash.toString("hex")}`;
}

export async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash || !/^[0-9a-f]{128}$/i.test(hash)) {
    return false;
  }

  const next = await derivePasswordHash(password, salt);
  const saved = Buffer.from(hash, "hex");
  return timingSafeEqual(next, saved);
}
