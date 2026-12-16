import { requireUser, AuthError } from "@/lib/auth-guards";
import { err } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import {
  collectTournamentReport,
  TournamentReportError,
} from "@/server/services/tournament-report";
import {
  createTournamentReportPdf,
  createTournamentReportXlsx,
} from "@/server/reports/tournament-report";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Month 2 #443: owner-only tournament report, `?format=pdf` or `?format=xlsx`.
 * Signed-in organizer only, and only for their own tournament (403 otherwise).
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  let response: Response;
  try {
    const user = await requireUser(undefined, false);
    const format = new URL(req.url).searchParams.get("format");
    if (format !== "pdf" && format !== "xlsx") {
      response = err("INVALID_REQUEST", "Choose a report format: pdf or xlsx.", 400);
    } else {
      const limit = await rateLimit(`tournament-report:${user.id}`, RATE_LIMITS.tournamentReport);
      if (!limit.ok) {
        response = err("TOO_MANY_REQUESTS", "Too many report downloads. Try again later.", 429);
      } else {
        const { id } = await ctx.params;
        const report = await collectTournamentReport(id, user.id);
        const data =
          format === "pdf"
            ? await createTournamentReportPdf(report)
            : await createTournamentReportXlsx(report);
        response = new Response(new Uint8Array(data), {
          headers: {
            "Content-Type":
              format === "pdf"
                ? "application/pdf"
                : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="ggg-tournament-${report.tournament.id}-${report.generatedAt.slice(0, 10)}.${format}"`,
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }
  } catch (error) {
    if (error instanceof AuthError) {
      response = err(
        error.status === 403 ? "FORBIDDEN" : "UNAUTHORIZED",
        error.message,
        error.status,
      );
    } else if (error instanceof TournamentReportError) {
      response = err(error.status === 404 ? "NOT_FOUND" : "FORBIDDEN", error.message, error.status);
    } else {
      response = err("REPORT_UNAVAILABLE", "Unable to create the report. Please try again.", 503);
    }
  }
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Vary", "Cookie");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

function methodNotAllowed(): Response {
  return err("METHOD_NOT_ALLOWED", "Method not allowed", 405);
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
