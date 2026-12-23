/**
 * Study-day helpers: the learner's "day" must follow their time zone, not UTC.
 * With UTC-based days, a study session at 21:00 in UTC-4 counted for the next
 * day and broke streaks at midnight UTC. All day keys are local `YYYY-MM-DD`.
 */

export const DEFAULT_STUDY_TIMEZONE = "America/Caracas";

const DAY_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function getDayFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = DAY_FORMATTER_CACHE.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    DAY_FORMATTER_CACHE.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * Validates an IANA time zone name, falling back to the default when the value
 * is missing or unknown (e.g. legacy rows or hand-edited profiles).
 */
export function normalizeTimeZone(candidate?: string | null): string {
  const trimmed = candidate?.trim();
  if (!trimmed) return DEFAULT_STUDY_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: trimmed });
    return trimmed;
  } catch {
    return DEFAULT_STUDY_TIMEZONE;
  }
}

/** Local calendar day for an instant, as `YYYY-MM-DD`. */
export function getZonedDayString(
  timeZone?: string | null,
  now = new Date()
): string {
  // en-CA yields ISO-like YYYY-MM-DD
  return getDayFormatter(normalizeTimeZone(timeZone)).format(now);
}

/** Shifts a `YYYY-MM-DD` calendar date by N days (negative goes back). */
export function shiftIsoDate(dayIso: string, days: number): string {
  return isoDaysAgo(dayIso, -days);
}

function isoDaysAgo(todayIso: string, daysAgo: number): string {
  const [year, month, day] = todayIso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - daysAgo))
    .toISOString()
    .slice(0, 10);
}

/** Local calendar day N days before today, as `YYYY-MM-DD`. */
export function getZonedDateDaysAgo(
  daysAgo: number,
  timeZone?: string | null,
  now = new Date()
): string {
  return isoDaysAgo(getZonedDayString(timeZone, now), daysAgo);
}

function getTimeZoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instantMs));
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    values.hour === "24" ? 0 : Number(values.hour),
    Number(values.minute),
    Number(values.second)
  );
  return asUtc - instantMs;
}

/**
 * UTC instant of local midnight N days before today, as an ISO string.
 * Used to bound timestamp ranges (review logs) by local calendar day.
 */
export function getZonedDayStartIso(
  daysAgo: number,
  timeZone?: string | null,
  now = new Date()
): string {
  const tz = normalizeTimeZone(timeZone);
  const dayIso = getZonedDateDaysAgo(daysAgo, tz, now);
  let guessMs = Date.parse(`${dayIso}T00:00:00Z`);
  for (let pass = 0; pass < 2; pass += 1) {
    const offsetMs = getTimeZoneOffsetMs(guessMs, tz);
    guessMs = Date.parse(`${dayIso}T00:00:00Z`) - offsetMs;
  }
  return new Date(guessMs).toISOString();
}
