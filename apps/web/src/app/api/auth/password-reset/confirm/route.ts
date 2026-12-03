import { ok, err } from "@/lib/api";
import { passwordResetConfirmSchema } from "@/lib/validation/password-reset";
import { PasswordResetError, resetPassword } from "@/server/services/password-reset";
import {
  guardPasswordResetRequest,
  noStore,
  readJson,
  unavailable,
} from "@/server/services/password-reset-http";

export const runtime = "nodejs";

/** Sets a new password from an emailed reset token and signs the account out everywhere (#433). */
export async function POST(req: Request): Promise<Response> {
  const blocked = await guardPasswordResetRequest(req, "confirm");
  if (blocked) return blocked;

  const parsed = passwordResetConfirmSchema.safeParse(await readJson(req));
  if (!parsed.success)
    return err("INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid request", 400);

  try {
    await resetPassword(parsed.data.token, parsed.data.password);
  } catch (e) {
    if (e instanceof PasswordResetError) return noStore(err(e.code, e.message, e.status));
    // Includes a failed pre-reset session revocation; the password is unchanged then.
    return unavailable();
  }
  return noStore(ok({ reset: true }));
}
