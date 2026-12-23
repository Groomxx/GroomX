export function normalizeAdminSearchQuery(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const query = value.trim().replace(/\s+/g, " ");
  if (!query) return null;
  if (query.length > 100) return null;
  return query;
}
