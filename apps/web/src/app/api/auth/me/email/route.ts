import { ok, err } from "@/lib/api";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { getCurrentUser, hasRole } from "@/lib/auth-guards";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { organizerEmailUpdateSchema } from "@/lib/validation/email-verification";
import {
  EmailVerificationError,
  THROTTLED_MESSAGE,
  verificationTokenHash,
} from "@/server/services/email-verification";
import {
  getOrganizerEmailStatus,
  saveVerifiedOrganizerEmail,
} from "@/server/services/organizer-email";

export const runtime = "nodejs";

function noStore(response: Response): Response {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/** Current account email status for the signed-in organizer. */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return err("UNAUTHORIZED", "Not authenticated", 401);
  return noStore(ok(await getOrganizerEmailStatus(user.id)));
}

/** Adds or changes the organizer's email from a verified `organizer-enrollment` proof (#432). */
export async function PUT(req: Request): Promise<Response> {
  try {
    assertSameOrigin(req);
  } catch (e) {
    if (e instanceof CsrfError) return err("CSRF_VIOLATION", "Cross-origin request rejected", 403);
    throw e;
  }
  const user = await getCurrentUser();
  if (!user) return err("UNAUTHORIZED", "Not authenticated", 401);
  if (!hasRole(user.role, "ORGANIZER")) return err("FORBIDDEN", "Forbidden", 403);

  try {
    const limit = await rateLimit(
      `organizer-email:save:${verificationTokenHash(user.id)}`,
      RATE_LIMITS.organizerEmailEnrollment,
    );
    if (!limit.ok) return err("TOO_MANY_REQUESTS", THROTTLED_MESSAGE, 429);
  } catch {
    return err(
      "VERIFICATION_UNAVAILABLE",
      "Email verification is temporarily unavailable. Please try again later.",
      503,
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err("INVALID_REQUEST", "Invalid request", 400);
  }
  const parsed = organizerEmailUpdateSchema.safeParse(body);
  if (!parsed.success)
    return err("INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid request", 400);

  try {
    const status = await saveVerifiedOrganizerEmail(
      user.id,
      parsed.data.email,
      parsed.data.emailVerificationToken,
    );
    return noStore(ok(status));
  } catch (e) {
    if (e instanceof EmailVerificationError) return err(e.code, e.message, e.status);
    return err("INTERNAL_ERROR", "Could not update your email", 500);
  }
}
