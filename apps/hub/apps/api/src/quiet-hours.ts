export function isInQuietHours(quietHours: string, now = new Date()): boolean {
  const trimmed = quietHours.trim();
  if (!trimmed) return false;
  const parts = trimmed.split("-");
  if (parts.length !== 2) return false;
  const start = Number(parts[0]);
  const end = Number(parts[1]);
  if (!Number.isInteger(start) || !Number.isInteger(end)) return false;

  const hour = now.getHours();
  if (start > end) {
    return hour >= start || hour < end;
  }
  return hour >= start && hour < end;
}
