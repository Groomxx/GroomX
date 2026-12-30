export function formatUnreadNotificationCount(count: number): string {
  if (!Number.isInteger(count) || count < 1) return "";
  return count > 99 ? "99+" : String(count);
}
