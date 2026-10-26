import "server-only";
import { requireUser } from "@/lib/auth-guards";
import { getAdminActivity } from "./admin-activity";
import { adminActivityQuerySchema, type AdminActivityQuery } from "@/lib/validation/admin-activity";
import type { ActivityReport } from "@/server/reports/activity-report";

export const MAX_REPORT_RECORDS = 1000;
export class ReportError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export async function collectActivityReport(input: AdminActivityQuery): Promise<ActivityReport> {
  await requireUser("ADMIN", false);
  const q = adminActivityQuerySchema.parse(input);
  const report: ActivityReport = {
    source: q.source,
    search: q.search,
    days: q.days,
    startDate: q.startDate,
    endDate: q.endDate,
    status: q.status,
    role: q.role,
    activity: q.activity,
    generatedAt: new Date().toISOString(),
    items: [],
  };
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    const result = await getAdminActivity({ ...q, page: undefined, cursor, take: 100 });
    if (result.available === false)
      throw new ReportError("This report source is currently unavailable.", 503);
    if (result.notice) report.notice = result.notice;
    report.items.push(...result.items);
    if (
      report.items.length > MAX_REPORT_RECORDS ||
      (report.items.length === MAX_REPORT_RECORDS && result.nextCursor)
    ) {
      throw new ReportError(
        `This report exceeds ${MAX_REPORT_RECORDS} records. Narrow the filters and try again.`,
        413,
      );
    }
    cursor = result.nextCursor ?? undefined;
    if (cursor && seen.has(cursor))
      throw new ReportError("Unable to complete the report. Please try again.", 503);
    if (cursor) seen.add(cursor);
  } while (cursor);
  return report;
}
