import { z } from "zod";
import { pageNumberSchema } from "./pagination";

export const activitySourceSchema = z.enum([
  "wallets",
  "registrations",
  "submissions",
  "events",
  "analytics",
]);
export const activityRoles = ["PLAYER", "ORGANIZER", "REFEREE", "UNKNOWN"] as const;
const selectedValues = (schema: z.ZodType<string>) =>
  z.preprocess(
    (value) =>
      value === undefined || value === "" ? [] : typeof value === "string" ? [value] : value,
    z
      .array(schema)
      .max(30)
      .transform((values) => [...new Set(values)]),
  );
const dateFilter = z.union([z.literal(""), z.iso.date()]).default("");
export const adminActivityQuerySchema = z
  .object({
    source: activitySourceSchema.default("registrations"),
    page: pageNumberSchema.optional(),
    cursor: z.string().min(1).max(1000).optional(),
    take: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(120).default(""),
    days: z.coerce.number().int().min(1).max(365).default(30),
    startDate: dateFilter,
    endDate: dateFilter,
    status: selectedValues(z.string().trim().min(1).max(80)),
    role: selectedValues(z.enum(activityRoles)),
    activity: selectedValues(z.string().trim().min(1).max(80)),
  })
  .refine((q) => !q.startDate || !q.endDate || q.startDate <= q.endDate, {
    message: "Start date must be on or before end date.",
    path: ["endDate"],
  });
export type AdminActivityQuery = z.infer<typeof adminActivityQuerySchema>;
export type ActivityFilters = Pick<
  AdminActivityQuery,
  "startDate" | "endDate" | "status" | "role" | "activity"
>;

/** Keep repeated multi-select values; duplicate scalar fields remain invalid. */
export function readActivitySearchParams(params: URLSearchParams) {
  return Object.fromEntries(
    [...new Set(params.keys())].map((key) => {
      const values = params.getAll(key);
      return [key, values.length === 1 ? values[0] : values];
    }),
  );
}

export function activityQueryParams(q: Partial<AdminActivityQuery>) {
  const params = new URLSearchParams();
  for (const key of ["source", "search", "startDate", "endDate", "cursor"] as const) {
    if (q[key]) params.set(key, q[key]);
  }
  if (q.take && q.take !== 25) params.set("take", String(q.take));
  if (q.page && q.page !== 1) params.set("page", String(q.page));
  if (q.days && q.days !== 30) params.set("days", String(q.days));
  for (const key of ["status", "role", "activity"] as const) {
    for (const value of q[key] ?? []) params.append(key, value);
  }
  return params;
}

/** Inclusive UTC calendar days, represented as a half-open timestamp interval. */
export function activityDateRange(q: Pick<AdminActivityQuery, "startDate" | "endDate">) {
  const gte = q.startDate ? new Date(`${q.startDate}T00:00:00.000Z`) : undefined;
  const lt = q.endDate ? new Date(`${q.endDate}T00:00:00.000Z`) : undefined;
  if (lt) lt.setUTCDate(lt.getUTCDate() + 1);
  return { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) };
}

export function activityFilterLabels(q: Partial<ActivityFilters>) {
  return [
    ...(q.startDate ? [["From (UTC)", q.startDate]] : []),
    ...(q.endDate ? [["Through (UTC)", q.endDate]] : []),
    ...(["status", "role", "activity"] as const).flatMap((key) =>
      q[key]?.length
        ? [[{ status: "Status", role: "Role", activity: "Activity" }[key], q[key].join(", ")]]
        : [],
    ),
  ];
}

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
