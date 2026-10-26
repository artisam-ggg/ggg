import { z } from "zod";

export const calendarDateSchema = z.union([z.literal(""), z.iso.date()]);
export type DateRange = { startDate?: string | undefined; endDate?: string | undefined };

export function isDateRangeOrdered(q: DateRange) {
  return !q.startDate || !q.endDate || q.startDate <= q.endDate;
}

/** Inclusive UTC calendar days, represented as a half-open timestamp interval. */
export function utcDateRange(q: DateRange) {
  const gte = q.startDate ? new Date(`${q.startDate}T00:00:00.000Z`) : undefined;
  const lt = q.endDate ? new Date(`${q.endDate}T00:00:00.000Z`) : undefined;
  if (lt) lt.setUTCDate(lt.getUTCDate() + 1);
  return { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) };
}
