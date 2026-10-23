import { z } from "zod";

export const activitySourceSchema = z.enum([
  "wallets",
  "registrations",
  "submissions",
  "events",
  "analytics",
]);
export const adminActivityQuerySchema = z.object({
  source: activitySourceSchema.default("registrations"),
  cursor: z.string().min(1).max(1000).optional(),
  take: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).default(""),
  days: z.coerce.number().int().min(1).max(365).default(30),
});
export type AdminActivityQuery = z.infer<typeof adminActivityQuerySchema>;

// Preserve PostHog's microsecond precision rather than round-tripping through Date.
export const analyticsCursorSchema = z.object({
  timestamp: z.string().regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|\+00:00)?$/),
  id: z.uuid(),
});

export function decodeAnalyticsCursor(cursor: string) {
  try {
    return analyticsCursorSchema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
  } catch {
    return analyticsCursorSchema.safeParse(null);
  }
}
