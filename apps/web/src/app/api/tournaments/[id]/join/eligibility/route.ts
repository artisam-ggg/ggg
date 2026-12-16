import { type NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { getJoinEligibility } from "@/server/services/join-eligibility";

function methodNotAllowed(): Response {
  return err("METHOD_NOT_ALLOWED", "Method not allowed", 405);
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

/**
 * Month 2 #442: read-only eligibility recheck. The join card calls this right
 * before it starts a join, so a stale page (full, past its deadline, cancelled)
 * shows a closed state instead of sending a verification email or asking the
 * wallet to sign. The prepare (POST) and submit routes recheck again.
 */
export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await ctx.params;
  const rl = await rateLimit(`join-eligibility:${id}`, RATE_LIMITS.joinEligibility);
  if (!rl.ok) return err("TOO_MANY_REQUESTS", "Too many requests. Try again later.", 429);
  try {
    const result = await getJoinEligibility(id);
    if (!result) return err("NOT_FOUND", "Tournament not found", 404);
    return ok(
      result.eligible
        ? { eligible: true as const }
        : { eligible: false as const, reason: result.reason, message: result.message },
    );
  } catch {
    return err("INTERNAL_ERROR", "Join eligibility is temporarily unavailable", 503);
  }
}
