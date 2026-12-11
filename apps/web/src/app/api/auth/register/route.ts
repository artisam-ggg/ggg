import { prisma } from "@/lib/db";
import { ok, err } from "@/lib/api";
import { registrationSchema } from "@/lib/auth-schemas";
import {
  requireEmailVerification,
  EmailVerificationError,
} from "@/server/services/email-verification";
import { hashPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";

function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export async function POST(req: Request): Promise<Response> {
  // 1. CSRF: same-origin only.
  try {
    assertSameOrigin(req);
  } catch (e) {
    if (e instanceof CsrfError) return err("CSRF_VIOLATION", "Cross-origin request rejected", 403);
    throw e;
  }

  // 2. Parse + validate (generic field-agnostic failure).
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err("INVALID_REQUEST", "Invalid request", 400);
  }
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success)
    return err(
      "INVALID_REQUEST",
      parsed.error.issues[0]?.message ?? "Invalid registration details",
      400,
    );
  const { username, password, email, emailVerificationToken } = parsed.data;

  // 3. Rate-limit per-IP AND per-username.
  const ip = clientIp(req);
  let byIp: { ok: boolean; remaining: number } | undefined;
  let byUser: { ok: boolean; remaining: number } | undefined;

  try {
    byIp = await rateLimit(`register:ip:${ip}`, RATE_LIMITS.registerIp);
    byUser = await rateLimit(`register:user:${username}`, RATE_LIMITS.registerUsername);
  } catch {
    return err(
      "REGISTRATION_UNAVAILABLE",
      "Registration is temporarily unavailable. Please try again later.",
      503,
    );
  }

  if (byIp && byUser && (!byIp.ok || !byUser.ok)) {
    return err("TOO_MANY_REQUESTS", "Too many attempts. Try again later.", 429);
  }

  // 4. Create the ORGANIZER. Rely on the unique constraint for dedupe → generic error.
  try {
    await requireEmailVerification(email, emailVerificationToken, "signup");
    const passwordHash = await hashPassword(password);
    const user = await prisma.$transaction(async (tx) => {
      const proof = await requireEmailVerification(email, emailVerificationToken, "signup", tx);
      const consumed = await tx.emailVerification.updateMany({
        where: { id: proof.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1)
        throw new EmailVerificationError(
          "EMAIL_VERIFICATION_REQUIRED",
          "Verify your Gmail address again.",
          403,
        );
      return tx.user.create({
        data: {
          username,
          passwordHash,
          role: "ORGANIZER",
          email,
          emailVerifiedAt: proof.verifiedAt,
        },
        select: { id: true, username: true },
      });
    });
    return ok({ id: user.id, username: user.username }, 201);
  } catch (e) {
    if (e instanceof EmailVerificationError) return err(e.code, e.message, e.status);
    if ((e as { code?: string }).code === "P2002") {
      return err("CONFLICT", "Could not create account", 409); // no enumeration
    }
    return err("INTERNAL_ERROR", "Could not create account", 500);
  }
}
