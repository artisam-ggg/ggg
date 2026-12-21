import { type NextRequest } from "next/server";
import { withAdminMutation, ok, err } from "../../lib/guard";
import { noticeActionSchema } from "@/lib/validation/notice-review";
import { actOnNotice } from "@/server/services/notice-review";

/** Review, re-queue, or record the receipt of one lifecycle notice (Month 2 #445). */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return withAdminMutation(req, "admin:notice", async (user) => {
    const parsed = noticeActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return err("INVALID_REQUEST", "Invalid notice action", 400);
    const { id } = await params;
    if (!(await actOnNotice(id, parsed.data.action, user.username)))
      return err("CONFLICT", "This notice has changed. Refresh the page and try again.", 409);
    return ok({ id });
  });
}
