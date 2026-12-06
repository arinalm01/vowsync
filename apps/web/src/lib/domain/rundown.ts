export interface RundownWindow {
  id: string;
  title: string;
  start_time: string; // HH:MM or HH:MM:SS
  end_time: string;   // HH:MM or HH:MM:SS
  sort_order: number;
}

function toSecondsOfDay(timeStr: string): number {
  const parts = timeStr.trim().split(":").map((n) => Number.parseInt(n, 10));
  const h = parts[0] || 0;
  const m = parts[1] || 0;
  const s = parts[2] || 0;
  return h * 3600 + m * 60 + s;
}

function getLocalSecondsOfDay(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const formatted = formatter.format(date);
  return toSecondsOfDay(formatted);
}

export function matchRundownForTimestamp(
  recordedAt: Date,
  timezone: string,
  rundowns: RundownWindow[]
): string | null {
  if (Number.isNaN(recordedAt.getTime()) || rundowns.length === 0) return null;

  const localSec = getLocalSecondsOfDay(recordedAt, timezone || "Asia/Jakarta");
  const sorted = [...rundowns].sort((a, b) => a.sort_order - b.sort_order);

  for (const r of sorted) {
    const startSec = toSecondsOfDay(r.start_time);
    const endSec = toSecondsOfDay(r.end_time);

    if (startSec <= endSec) {
      if (localSec >= startSec && localSec <= endSec) return r.id;
    } else {
      // Cross-midnight window (e.g., 22:00:00 -> 01:30:00)
      if (localSec >= startSec || localSec <= endSec) return r.id;
    }
  }

  return null;
}
