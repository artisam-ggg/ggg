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
import { emailAlreadyRegistered, gmailAccountExists } from "@/server/services/account-email";

const USERNAME_TAKEN = () =>
  err("USERNAME_TAKEN", "That username is already taken. Choose a different username.", 409);

/** Which unique field a Prisma P2002 error hit, if it says. */
function uniqueTarget(error: unknown): string {
  const meta = (error as { meta?: { target?: unknown } }).meta;
  const target = meta?.target;
  return Array.isArray(target) ? target.join(",") : String(target ?? "");
}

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

  // 4. Create the ORGANIZER. Usernames are public handles, so a taken one is
  // named. A taken Gmail is named only after the verification proof shows the
  // requester owns that inbox. The unique constraints still catch races.
  try {
    await requireEmailVerification(email, emailVerificationToken, "signup");
    if (await prisma.user.findUnique({ where: { username }, select: { id: true } }))
      return USERNAME_TAKEN();
    if (await gmailAccountExists(email)) throw emailAlreadyRegistered();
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
      if (uniqueTarget(e).includes("email")) {
        const taken = emailAlreadyRegistered();
        return err(taken.code, taken.message, taken.status);
      }
      return USERNAME_TAKEN();
    }
    return err("INTERNAL_ERROR", "Could not create account", 500);
  }
}
