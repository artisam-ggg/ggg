// Calendar-date filters entered in a viewer's timezone, converted to UTC instants.

const TIME_ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/;

/** True for an IANA timezone name this runtime knows, e.g. "Asia/Manila" or "UTC". */
export function isValidTimeZone(timeZone: string): boolean {
  if (timeZone.length > 64 || !TIME_ZONE_NAME.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Milliseconds the zone's wall clock is ahead of UTC at the instant `ms`. */
function zoneOffsetMs(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wallClockAsUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return wallClockAsUtc - Math.floor(ms / 1000) * 1000;
}

/** The UTC instant of 00:00 on `isoDate` (YYYY-MM-DD) in `timeZone`. */
function zonedMidnightUtc(isoDate: string, timeZone: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const wallMidnight = Date.UTC(y, m - 1, d);
  // Two passes settle the offset when midnight is near a DST change.
  let utc = wallMidnight - zoneOffsetMs(wallMidnight, timeZone);
  utc = wallMidnight - zoneOffsetMs(utc, timeZone);
  return new Date(utc);
}

function nextIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * Inclusive calendar dates in `timeZone` → a UTC instant range. The end is
 * exclusive at the next local midnight, so the whole last day is included.
 */
export function zonedDateRangeToUtc(
  from: string | undefined,
  to: string | undefined,
  timeZone: string,
): { gte?: Date; lt?: Date } {
  return {
    ...(from ? { gte: zonedMidnightUtc(from, timeZone) } : {}),
    ...(to ? { lt: zonedMidnightUtc(nextIsoDate(to), timeZone) } : {}),
  };
}
