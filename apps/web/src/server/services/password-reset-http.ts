import { createHash } from "node:crypto";
import { err } from "@/lib/api";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";

/** Same text as every other throttled auth request, so limits never reveal which key tripped. */
export const THROTTLED_MESSAGE = "Too many requests. Please wait before trying again.";

export function noStore(response: Response): Response {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/**
 * Shared front door for the two Forgot Password endpoints (#433): same-origin
 * check, then a per-IP limit that fails closed. Returns an error response to
 * send, or null to continue. The IP is hashed before it becomes a Redis key.
 */
export async function guardPasswordResetRequest(
  req: Request,
  step: "request" | "confirm",
): Promise<Response | null> {
  try {
    assertSameOrigin(req);
  } catch (e) {
    if (e instanceof CsrfError) return err("CSRF_VIOLATION", "Cross-origin request rejected", 403);
    throw e;
  }
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  try {
    const limit = await rateLimit(
      `password-reset:${step}:ip:${createHash("sha256").update(ip).digest("hex")}`,
      step === "request" ? RATE_LIMITS.passwordResetRequestIp : RATE_LIMITS.passwordResetConfirmIp,
    );
    if (!limit.ok) return err("TOO_MANY_REQUESTS", THROTTLED_MESSAGE, 429);
  } catch {
    return unavailable();
  }
  return null;
}

export function unavailable(): Response {
  return err(
    "PASSWORD_RESET_UNAVAILABLE",
    "Password reset is temporarily unavailable. Please try again later.",
    503,
  );
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}
