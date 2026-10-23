import { z } from "zod";
import { requireUser, AuthError } from "@/lib/auth-guards";
import { err } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import {
  adminActivityQuerySchema,
  readActivitySearchParams,
} from "@/lib/validation/admin-activity";
import { collectActivityReport, ReportError } from "@/server/services/admin-reports";
import { createActivityPdf, createActivityXlsx } from "@/server/reports/activity-report";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const exportQuerySchema = z.intersection(
  adminActivityQuerySchema,
  z.object({ format: z.enum(["pdf", "xlsx"]) }),
);

export async function GET(req: Request): Promise<Response> {
  let response: Response;
  try {
    const user = await requireUser("ADMIN", false);
    const parsed = exportQuerySchema.safeParse(
      readActivitySearchParams(new URL(req.url).searchParams),
    );
    if (!parsed.success)
      response = err("INVALID_REQUEST", "Invalid report filters or format.", 400);
    else {
      const limit = await rateLimit(`admin:report:${user.id}`, { limit: 5, windowSec: 60 });
      if (!limit.ok)
        response = err("TOO_MANY_REQUESTS", "Too many exports. Please try again later.", 429);
      else {
        const report = await collectActivityReport(parsed.data);
        const format = parsed.data.format;
        const data =
          format === "pdf" ? await createActivityPdf(report) : await createActivityXlsx(report);
        response = new Response(new Uint8Array(data), {
          headers: {
            "Content-Type":
              format === "pdf"
                ? "application/pdf"
                : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="ggg-${parsed.data.source}-${report.generatedAt.slice(0, 10)}.${format}"`,
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }
  } catch (error) {
    if (error instanceof AuthError)
      response = err(
        error.status === 403 ? "FORBIDDEN" : "UNAUTHORIZED",
        error.message,
        error.status,
      );
    else if (error instanceof ReportError)
      response = err("REPORT_UNAVAILABLE", error.message, error.status);
    else
      response = err("REPORT_UNAVAILABLE", "Unable to export the report. Please try again.", 503);
  }
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Vary", "Cookie");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
