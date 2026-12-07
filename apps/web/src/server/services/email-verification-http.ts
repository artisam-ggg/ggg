import { ok, err } from "@/lib/api";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { getCurrentUser } from "@/lib/auth-guards";
import {
  emailVerificationRequestSchema,
  emailVerificationConfirmSchema,
} from "@/lib/validation/email-verification";
import {
  requestEmailVerification,
  confirmEmailVerification,
  verificationRateLimit,
  EmailVerificationError,
} from "./email-verification";

export function emailVerificationHandler(action: "send" | "confirm") {
  return async (req: Request): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const ip =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "unknown";
      await verificationRateLimit(ip, action);
      const reader = req.body?.getReader();
      if (!reader) return err("INVALID_REQUEST", "Invalid request", 400);
      let raw = "";
      try {
        const decoder = new TextDecoder();
        let bytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 2048) {
            await reader.cancel();
            return err("INVALID_REQUEST", "Request is too large", 400);
          }
          raw += decoder.decode(value, { stream: true });
        }
        raw += decoder.decode();
      } finally {
        reader.releaseLock();
      }
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return err("INVALID_REQUEST", "Invalid request", 400);
      }
      if (action === "send") {
        const parsed = emailVerificationRequestSchema.safeParse(body);
        if (!parsed.success)
          return err("INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid email", 400);
        if (parsed.data.purpose !== "organizer-enrollment")
          return ok(await requestEmailVerification(parsed.data));
        // Enrollment is bound to the session account, never to a body-supplied id.
        const user = await getCurrentUser();
        if (!user) return err("UNAUTHORIZED", "Sign in to add an email to your account.", 401);
        return ok(await requestEmailVerification(parsed.data, user.id));
      }
      const parsed = emailVerificationConfirmSchema.safeParse(body);
      if (!parsed.success)
        return err("INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid code", 400);
      const response = ok(
        await confirmEmailVerification(parsed.data.challengeId, parsed.data.code),
      );
      response.headers.set("Cache-Control", "no-store");
      return response;
    } catch (error) {
      if (error instanceof CsrfError)
        return err("CSRF_VIOLATION", "Cross-origin request rejected", 403);
      if (error instanceof EmailVerificationError)
        return err(error.code, error.message, error.status);
      return err(
        "VERIFICATION_UNAVAILABLE",
        "Email verification is temporarily unavailable. Please try again later.",
        503,
      );
    }
  };
}
