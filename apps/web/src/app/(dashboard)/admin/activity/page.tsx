import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { getAdminActivity } from "@/server/services/admin-activity";
import { adminActivityQuerySchema, decodeAnalyticsCursor } from "@/lib/validation/admin-activity";
import { ReportExportButtons } from "@/components/admin/ReportExportButtons";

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
        <p className="mt-4 text-on-surface-variant">Invalid activity filters.</p>
        <Link href="/admin/activity" className="text-primary underline">
          Reset filters
        </Link>
      </main>
    );
  }
  const q = parsed.data;
  let data;
  try {
    data = await getAdminActivity(q);
  } catch {
    data = {
      items: [],
      nextCursor: null,
      notice: "Activity is temporarily unavailable. Please try again.",
    };
  }
  const next = new URLSearchParams({
    source: q.source,
    take: String(q.take),
    search: q.search,
    days: String(q.days),
  });
  if (data.nextCursor) next.set("cursor", data.nextCursor);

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
            href={`/admin/activity?source=${source}`}
            aria-current={q.source === source ? "page" : undefined}
            className={`rounded-lg border px-4 py-2 focus-visible:outline-2 focus-visible:outline-acid-yellow ${q.source === source ? "border-primary text-primary" : "border-outline-variant text-on-surface"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <form className="mt-6 flex flex-wrap items-end gap-4" action="/admin/activity">
        <input type="hidden" name="source" value={q.source} />
        {q.source === "analytics" ? (
          <label className="text-on-surface">
            Last days
            <input
              name="days"
              type="number"
              min="1"
              max="365"
              defaultValue={q.days}
              className="ml-3 w-24 rounded border border-outline-variant bg-surface p-2"
            />
          </label>
        ) : (
          <label className="grow text-on-surface">
            {q.source === "events"
              ? "Search tournament or transaction hash"
              : "Search name, email, contact, wallet, tournament, or hash"}
            <input
              name="search"
              maxLength={120}
              defaultValue={q.search}
              className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2"
            />
          </label>
        )}
        <label className="text-on-surface">
          Rows
          <select
            name="take"
            defaultValue={q.take}
            className="ml-3 rounded border border-outline-variant bg-surface p-2"
          >
            {[25, 50, 100].map((take) => (
              <option key={take} value={take}>
                {take}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-on-primary">
          Apply filters
        </button>
      </form>
      <div className="mt-5">
        <ReportExportButtons source={q.source} search={q.search} days={q.days} />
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
      <div className="mt-6 flex gap-6">
        <Link
          href={`/admin/activity?${new URLSearchParams({ source: q.source, take: String(q.take), search: q.search, days: String(q.days) })}`}
          className="text-primary underline"
        >
          Refresh / newest
        </Link>
        {data.nextCursor && (
          <Link href={`/admin/activity?${next}`} className="text-primary underline">
            Older activity
          </Link>
        )}
      </div>
    </main>
  );
}
