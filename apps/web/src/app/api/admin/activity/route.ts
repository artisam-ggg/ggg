import { requireAdminApi, ok, err, AuthError } from "../lib/guard";
import { getAdminActivity } from "@/server/services/admin-activity";
import {
  adminActivityQuerySchema,
  decodeAnalyticsCursor,
  readActivitySearchParams,
} from "@/lib/validation/admin-activity";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  // Apply privacy headers to success, validation failures, and authorization failures alike.
  const response = await handle(req);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Vary", "Cookie");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}

async function handle(req: Request): Promise<Response> {
  const authError = await requireAdminApi();
  if (authError) return authError;
  const parsed = adminActivityQuerySchema.safeParse(
    readActivitySearchParams(new URL(req.url).searchParams),
  );
  if (!parsed.success) return err("INVALID_REQUEST", "Invalid activity filters", 400);
  if (
    parsed.data.source === "analytics" &&
    parsed.data.cursor &&
    !decodeAnalyticsCursor(parsed.data.cursor).success
  ) {
    return err("INVALID_REQUEST", "Invalid activity cursor", 400);
  }
  try {
    return ok(await getAdminActivity(parsed.data));
  } catch (error) {
    if (error instanceof AuthError) {
      return err(error.status === 403 ? "FORBIDDEN" : "UNAUTHORIZED", error.message, error.status);
    }
    return err("ACTIVITY_UNAVAILABLE", "Activity is temporarily unavailable.", 503);
  }
}
