"use client";

import { useRouter } from "next/navigation";
import type { NoticeAction } from "@/lib/validation/notice-review";
import { parseAdminResponse, useAdminAction } from "./use-admin-action";

const LABELS: Record<NoticeAction, string> = {
  review: "Mark reviewed",
  retry: "Send again",
  received: "Mark received",
};

export function NoticeActions({
  id,
  actions,
  mayHaveArrived = false,
}: {
  id: string;
  actions: NoticeAction[];
  /** The last send had no recorded outcome, so sending again could duplicate it. */
  mayHaveArrived?: boolean;
}) {
  const router = useRouter();
  const { status, error, execute } = useAdminAction<void>();

  async function run(action: NoticeAction) {
    if (
      action === "retry" &&
      mayHaveArrived &&
      !confirm("This person may already have received this notice. Send it again?")
    )
      return;
    await execute(async () => {
      const res = await fetch(`/api/admin/notices/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await parseAdminResponse(res);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          onClick={() => run(action)}
          disabled={status === "loading"}
          className="rounded-lg border border-outline-variant px-3 py-1 text-primary hover:border-primary focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
        >
          {LABELS[action]}
        </button>
      ))}
      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}
    </div>
  );
}
