import { z } from "zod";

export const MAX_ADMIN_PAGE = 1_000_000;
export const pageNumberSchema = z.coerce.number().int().min(1).max(MAX_ADMIN_PAGE);

/** Keep cursor pagination available to API clients and report exports. */
export function adminPageOffset(q: {
  page?: number | undefined;
  take: number;
  cursor?: string | undefined;
}) {
  return q.cursor ? 0 : ((q.page ?? 1) - 1) * q.take;
}
