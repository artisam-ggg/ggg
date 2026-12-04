import { after } from "next/server";
import { ok, err } from "@/lib/api";
import {
  PASSWORD_RESET_REQUESTED_MESSAGE,
  passwordResetRequestSchema,
} from "@/lib/validation/password-reset";
import { requestPasswordReset } from "@/server/services/password-reset";
import {
  guardPasswordResetRequest,
  noStore,
  readJson,
} from "@/server/services/password-reset-http";

export const runtime = "nodejs";

/**
 * Forgot Password (#433). Always answers with the same message. The lookup,
 * token write and email run after the response is sent, so neither the body
 * nor the timing shows whether an account matched.
 */
export async function POST(req: Request): Promise<Response> {
  const blocked = await guardPasswordResetRequest(req, "request");
  if (blocked) return blocked;

  const parsed = passwordResetRequestSchema.safeParse(await readJson(req));
  if (!parsed.success)
    return err("INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid request", 400);

  const { identifier } = parsed.data;
  after(async () => {
    try {
      await requestPasswordReset(identifier);
    } catch {
      // Never log the identifier or provider error text: either can hold personal data.
      console.error("[password-reset] could not issue a reset link");
    }
  });
  return noStore(ok({ message: PASSWORD_RESET_REQUESTED_MESSAGE }));
}
