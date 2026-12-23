import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { getAdminActivity } from "@/server/services/admin-activity";
import {
  adminActivityQuerySchema,
  decodeAnalyticsCursor,
  activityQueryParams,
} from "@/lib/validation/admin-activity";
import { ActivityFilters } from "@/components/admin/ActivityFilters";
import { ReportExportButtons } from "@/components/admin/ReportExportButtons";
import { Pagination } from "@/components/admin/Pagination";

export const metadata: Metadata = { title: "Admin activity" };

const sources = [
  ["wallets", "Wallet signups"],
  ["registrations", "Registrations"],
  ["submissions", "Join submissions"],
  ["events", "Contract events"],
  ["analytics", "PostHog activity"],
] as const;

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser("ADMIN");
  const parsed = adminActivityQuerySchema.safeParse(await searchParams);
  if (
    !parsed.success ||
    (parsed.data.source === "analytics" &&
      parsed.data.cursor &&
      !decodeAnalyticsCursor(parsed.data.cursor).success)
  ) {
    return (
      <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12">
        <h1 className="text-3xl font-bold text-on-surface">Activity</h1>
        <p className="mt-4 text-on-surface-variant">
          Invalid activity filters. Check that the start date is on or before the end date.
        </p>
        <Link href="/admin/activity" className="text-primary underline">
          Reset filters
        </Link>
      </main>
    );
  }
  const q = parsed.data;
  let data;
  try {
    data = await getAdminActivity(q, { includeTotal: true });
  } catch {
    data = {
      items: [],
      nextCursor: null,
      total: undefined,
      notice: "Activity is temporarily unavailable. Please try again.",
    };
  }
  const newest = activityQueryParams({ ...q, cursor: undefined, page: undefined });

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[32px] font-bold text-on-surface">Activity</h1>
        <Link href="/admin" className="text-primary hover:underline">
          Back to admin
        </Link>
      </div>
      <p className="mt-3 text-on-surface-variant">
        Private registration details, transaction history, and product activity across GGG. Player
        names are supplied during registration; wallet roles describe the flow and do not grant
        account permissions.
      </p>
      <nav aria-label="Activity sources" className="mt-6 flex flex-wrap gap-4">
        {sources.map(([source, label]) => (
          <Link
            key={source}
            href={`/admin/activity?${activityQueryParams({ ...q, source, cursor: undefined, page: undefined })}`}
            aria-current={q.source === source ? "page" : undefined}
            className={`rounded-lg border px-4 py-2 focus-visible:outline-2 focus-visible:outline-acid-yellow ${q.source === source ? "border-primary text-primary" : "border-outline-variant text-on-surface"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <ActivityFilters key={newest.toString()} query={q} />
      <div className="mt-5">
        <ReportExportButtons source={q.source} search={q.search} days={q.days} filters={q} />
      </div>
      {q.source === "submissions" && (
        <p className="mt-4 text-on-surface-variant">
          Submitted registration details are unverified and may belong to a pending or failed
          transaction.
        </p>
      )}
      {q.source === "events" && (
        <p className="mt-4 text-on-surface-variant">
          Confirmed contract events recorded by GGG. Account and tournament management are available
          from the admin overview.
        </p>
      )}
      {data.notice && (
        <p role="status" className="mt-4 text-on-surface-variant">
          {data.notice}
        </p>
      )}
      <section
        aria-label="Activity records"
        className="mt-6 max-h-[65vh] overflow-auto rounded-xl border border-outline-variant"
      >
        <table className="w-full min-w-[2200px] table-fixed text-left text-sm text-on-surface">
          <thead className="sticky top-0 bg-surface">
            <tr className="border-b border-outline-variant text-on-surface-variant">
              {[
                "Time (UTC)",
                "Activity",
                "Wallet address",
                "Role",
                "Username / player name",
                "Email",
                "Contact",
                "Status",
                "Tournament",
                "tx_hash",
                "Details",
              ].map((name) => (
                <th key={name} scope="col" className="whitespace-nowrap px-4 py-3">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {data.items.map((item) => (
              <tr key={item.id}>
                {[
                  item.timestamp,
                  item.activity,
                  item.walletAddress,
                  item.role,
                  item.username,
                  item.email,
                  item.contactNumber,
                  item.status,
                ].map((value, index) => (
                  <td key={index} className="max-w-80 break-words px-4 py-3 align-top">
                    {value || "—"}
                  </td>
                ))}
                <td className="px-4 py-3 align-top">
                  {item.tournamentId ? (
                    <Link
                      className="text-primary underline"
                      href={`/admin/tournaments/${encodeURIComponent(item.tournamentId)}`}
                    >
                      {item.tournamentName || item.tournamentId}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="max-w-80 break-all px-4 py-3 align-top font-mono">
                  {item.txHash || "—"}
                </td>
                <td className="max-w-96 break-words px-4 py-3 align-top">{item.details || "—"}</td>
              </tr>
            ))}
            {!data.items.length && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-on-surface-variant">
                  No activity records to display.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <Pagination
        pathname="/admin/activity"
        params={newest}
        page={q.page ?? 1}
        count={data.items.length}
        total={data.total}
        pageSize={q.take}
        hasNext={!!data.nextCursor}
        label="Activity"
      />
      <div className="mt-4">
        <Link href={`/admin/activity?${newest}`} className="text-primary underline">
          Refresh / newest
        </Link>
      </div>
    </main>
  );
}
