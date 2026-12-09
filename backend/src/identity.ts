export const PARTNER_PENDING_MESSAGE =
  "Your GroomX Partner account is currently under review. Our admin team is reviewing your registration. Once your account is approved, you will be able to log in and access your partner dashboard. Thank you for your patience.";

export function normalizeGroomXEmail(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

export function normalizeIndianPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 14 && digits.startsWith("0091")) return digits.slice(4);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}
