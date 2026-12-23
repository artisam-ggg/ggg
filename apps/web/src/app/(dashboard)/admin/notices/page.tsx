import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { noticeListQuerySchema, type NoticeView } from "@/lib/validation/notice-review";
import { listNotices, type NoticeListItem } from "@/server/services/notice-review";
import { NoticeActions } from "@/components/admin/NoticeActions";
import { Pagination } from "@/components/admin/Pagination";

export const metadata: Metadata = { title: "Email notices" };

const TAKE = 25;
const views: [NoticeView, string][] = [
  ["failed", "Needs review"],
  ["reviewed", "Reviewed"],
  ["pending", "Waiting to send"],
  ["sent", "Accepted by Gmail"],
  ["skipped", "Skipped"],
];
const columns = [
  "Queued (UTC)",
  "Event",
  "Tournament",
  "Recipient",
  "Attempts",
  "Last error",
  "Actions",
  "Accepted (UTC)",
  "Received (UTC)",
  "Reviewed (UTC)",
];
const time = (value: Date | null) =>
  value ? value.toISOString().slice(0, 19).replace("T", " ") : "—";

function actions(item: NoticeListItem) {
  if (item.status === "FAILED")
    return (
      <NoticeActions
        id={item.id}
        actions={item.reviewedAt ? ["retry"] : ["review", "retry"]}
        mayHaveArrived={item.lastErrorCode === "OUTCOME_UNKNOWN"}
      />
    );
  if (item.status === "SENT" && item.acceptedAt && !item.receivedAt)
    return <NoticeActions id={item.id} actions={["received"]} />;
  return "—";
}

export default async function AdminNoticesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser("ADMIN");
  const { view, page } = noticeListQuerySchema.parse(await searchParams);
  const { items, total } = await listNotices({ view, page, take: TAKE });

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
      <h1 className="text-[32px] font-bold text-on-surface">Email notices</h1>
      <p className="mt-3 text-on-surface-variant">
        Notices sent after confirmed tournament events. A failed email never changes the tournament
        or its on-chain records. &ldquo;Accepted&rdquo; means Gmail took the email;
        &ldquo;received&rdquo; is recorded only after someone sees it in the inbox.
      </p>
      <nav aria-label="Notice lists" className="mt-6 flex flex-wrap gap-4">
        {views.map(([value, label]) => (
          <Link
            key={value}
            href={`/admin/notices?view=${value}`}
            aria-current={value === view ? "page" : undefined}
            className={`rounded-lg border px-4 py-2 focus-visible:outline-2 focus-visible:outline-acid-yellow ${value === view ? "border-primary text-primary" : "border-outline-variant text-on-surface"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <section
        aria-label="Notices"
        className="mt-6 overflow-auto rounded-xl border border-outline-variant"
      >
        <table className="w-full min-w-[1300px] text-left text-sm text-on-surface">
          <thead>
            <tr className="border-b border-outline-variant text-on-surface-variant">
              {columns.map((name) => (
                <th key={name} scope="col" className="whitespace-nowrap px-4 py-3">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {items.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-3">{time(item.createdAt)}</td>
                <td className="px-4 py-3">{item.eventType}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/tournaments/${encodeURIComponent(item.tournamentId)}`}
                    className="text-primary underline"
                  >
                    {item.tournamentName}
                  </Link>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span>{item.recipient}</span>
                  <span className="block text-on-surface-variant">
                    {item.recipientRole === "ORGANIZER" ? "Organizer" : "Player"}
                  </span>
                </td>
                <td className="px-4 py-3">{item.attempts}</td>
                <td className="px-4 py-3">{item.lastErrorCode ?? "—"}</td>
                <td className="px-4 py-3">{actions(item)}</td>
                <td className="whitespace-nowrap px-4 py-3">{time(item.acceptedAt)}</td>
                <td className="whitespace-nowrap px-4 py-3">{time(item.receivedAt)}</td>
                <td className="px-4 py-3">
                  {time(item.reviewedAt)}
                  {item.reviewedBy && (
                    <span className="block text-on-surface-variant">{item.reviewedBy}</span>
                  )}
                </td>
              </tr>
            ))}
            {!items.length && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-on-surface-variant"
                >
                  No notices in this list.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <Pagination
        pathname="/admin/notices"
        params={new URLSearchParams({ view })}
        page={page}
        count={items.length}
        total={total}
        pageSize={TAKE}
        hasNext={page * TAKE < total}
        label="Email notices"
      />
    </main>
  );
}
