export const RESERVED_SLUGS = new Set([
  "login",
  "register",
  "dashboard",
  "api",
  "health",
  "_next",
  "favicon.ico",
]);

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.trim().toLowerCase());
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(utcDate);

  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = Number.parseInt(p.value, 10);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const localAsUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  return localAsUtc - utcDate.getTime();
}

export function computeDefaultSlaDeadline(eventDate: string, timezone = "Asia/Jakarta"): Date {
  const [y, m, d] = eventDate.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) throw new Error(`Invalid eventDate: ${eventDate}`);

  // Start with UTC representation of eventDate 23:59:59, then subtract timezone offset
  const targetLocalWall = Date.UTC(y, m - 1, d, 23, 59, 59);
  const approxUtc = new Date(targetLocalWall);
  const offsetMs = getTimeZoneOffsetMs(approxUtc, timezone);
  const eventEndUtc = targetLocalWall - offsetMs;
  return new Date(eventEndUtc + 24 * 60 * 60 * 1000);
}
