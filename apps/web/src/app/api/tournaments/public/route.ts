import { createHash } from "node:crypto";
import { ok, err } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { publicDirectoryQuerySchema } from "@/lib/validation/public-directory";
import { listPublicTournaments } from "@/server/services/public-directory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function methodNotAllowed(): Response {
  return err("METHOD_NOT_ALLOWED", "Method not allowed", 405);
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
export const OPTIONS = methodNotAllowed;

/**
 * Month 2 #440: anonymous public tournament directory. No session is read.
 * Eligibility and the field allowlist live in the service, so no query
 * parameter can return an unlisted, draft, unconfirmed, full, expired,
 * finished or cancelled tournament, or any contact field.
 */
export async function GET(req: Request): Promise<Response> {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  try {
    const limit = await rateLimit(
      `public-directory:ip:${createHash("sha256").update(ip).digest("hex")}`,
      RATE_LIMITS.publicDirectoryIp,
    );
    if (!limit.ok) {
      return err("TOO_MANY_REQUESTS", "Too many requests. Try again shortly.", 429);
    }
  } catch {
    // A rate-limit store outage must not hide a read-only public page.
  }

  const query = publicDirectoryQuerySchema.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!query.success) {
    return err("INVALID_REQUEST", query.error.issues[0]?.message ?? "Invalid query", 400);
  }

  try {
    return ok(await listPublicTournaments(query.data));
  } catch (error) {
    console.error("Public tournament directory failed", error);
    return err("INTERNAL_ERROR", "Could not load tournaments", 500);
  }
}
