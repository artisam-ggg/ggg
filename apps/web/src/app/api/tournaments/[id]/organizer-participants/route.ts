import { ok, err } from "@/lib/api";
import { requireUser, AuthError } from "@/lib/auth-guards";
import { getOrganizerParticipants } from "@/server/services/tournaments";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  let user;
  try {
    user = await requireUser(undefined, false);
  } catch (e) {
    if (e instanceof AuthError) {
      return err(e.status === 403 ? "FORBIDDEN" : "UNAUTHORIZED", e.message, e.status);
    }
    throw e;
  }

  const { id } = await ctx.params;

  try {
    const data = await getOrganizerParticipants(id, user.id);
    if (!data) return err("NOT_FOUND", "Tournament not found", 404);
    return ok(data);
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 403) return err("FORBIDDEN", (e as Error).message, 403);
    if (status === 404) return err("NOT_FOUND", (e as Error).message, 404);
    return err("INTERNAL_ERROR", "Could not fetch participants", 500);
  }
}
