import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { listAllTournaments } from "@/server/services/admin";
import { adminTournamentListQuerySchema } from "@/lib/validation/admin";
import { Pagination } from "@/components/admin/Pagination";
import { DateRangeFields } from "@/components/admin/DateRangeFields";

export const metadata: Metadata = { title: "Admin tournaments" };

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminTournamentsPage({ searchParams }: PageProps) {
  await requireUser("ADMIN");

  const parsed = adminTournamentListQuerySchema.safeParse(await searchParams);
  if (!parsed.success) {
    return (
      <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
        <h1 className="text-[32px] font-bold text-on-surface">Tournaments</h1>
        <p role="alert" className="mt-4 text-on-surface-variant">
          Invalid tournament filters. Use a search of up to 120 characters and select a valid status
          and asset. Check that the start date is on or before the end date.
        </p>
        <Link
          href="/admin/tournaments"
          className="mt-4 inline-block text-primary underline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Reset filters
        </Link>
      </main>
    );
  }
  const q = parsed.data;

  const { items, nextCursor, total } = await listAllTournaments(q);
  const nextParams = new URLSearchParams({ take: String(q.take) });
  if (q.search) nextParams.set("search", q.search);
  if (q.status) nextParams.set("status", q.status);
  if (q.asset) nextParams.set("asset", q.asset);
  if (q.startDate) nextParams.set("startDate", q.startDate);
  if (q.endDate) nextParams.set("endDate", q.endDate);

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
      <div className="flex items-center justify-between">
        <h1 className="text-[32px] font-bold -tracking-[0.02em] text-on-surface">Tournaments</h1>
        <Link
          href="/admin"
          className="label-caps text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
        >
          ← Back to admin
        </Link>
      </div>

      <form
        key={JSON.stringify([q.search, q.status, q.asset, q.take, q.startDate, q.endDate])}
        action="/admin/tournaments"
        method="get"
        aria-label="Search and filter tournaments"
        className="mt-8 grid gap-4 rounded-xl border border-outline-variant bg-surface-container-low p-5 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <label className="text-sm text-on-surface">
          Rows per page
          <select
            name="take"
            defaultValue={q.take}
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            {[...new Set([10, 20, 25, 50, 100, q.take])]
              .sort((a, b) => a - b)
              .map((take) => (
                <option key={take} value={take}>
                  {take}
                </option>
              ))}
          </select>
        </label>
        <label className="text-sm text-on-surface sm:col-span-2 lg:col-span-1">
          Search tournaments
          <input
            type="search"
            name="search"
            defaultValue={q.search ?? ""}
            maxLength={120}
            placeholder="Name, game, or organizer"
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          />
        </label>
        <label className="text-sm text-on-surface lg:min-w-36">
          Status
          <select
            name="status"
            defaultValue={q.status ?? ""}
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="FINISHED">Finished</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
        <label className="text-sm text-on-surface lg:min-w-28">
          Asset
          <select
            name="asset"
            defaultValue={q.asset ?? ""}
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">All assets</option>
            <option value="XLM">XLM</option>
            <option value="USDC">USDC</option>
          </select>
        </label>
        <DateRangeFields startDate={q.startDate} endDate={q.endDate} />
        <button
          type="submit"
          className="label-caps rounded-lg bg-primary px-5 py-3 text-on-primary transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          Apply filters
        </button>
        <Link
          href="/admin/tournaments"
          className="py-3 text-center text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Clear filters
        </Link>
      </form>

      <section
        aria-label="Tournament list"
        tabIndex={0}
        className="mt-8 overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className="w-full min-w-[720px]">
          <thead>
            <tr className="label-caps text-left text-on-surface-variant">
              <th scope="col" className="py-2 pr-4">
                Name
              </th>
              <th scope="col" className="py-2 pr-4">
                Game
              </th>
              <th scope="col" className="py-2 pr-4">
                Status
              </th>
              <th scope="col" className="py-2 pr-4">
                Asset
              </th>
              <th scope="col" className="py-2 pr-4">
                Organizer
              </th>
              <th scope="col" className="py-2 pr-4">
                Players
              </th>
              <th scope="col" className="py-2">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {!items.length && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-on-surface-variant">
                  {q.search || q.status || q.asset || q.startDate || q.endDate
                    ? "No tournaments match your search and filters. Try another search, status, or asset."
                    : "No tournaments to display."}
                </td>
              </tr>
            )}
            {items.map((t) => (
              <tr key={t.id} className="text-on-surface">
                <td className="py-3 pr-4">{t.name}</td>
                <td className="py-3 pr-4">{t.gameTitle}</td>
                <td className="py-3 pr-4">{t.status}</td>
                <td className="py-3 pr-4">{t.asset}</td>
                <td className="data-mono py-3 pr-4">{t.organizerUsername}</td>
                <td className="py-3 pr-4">{t.participantCount}</td>
                <td className="py-3">
                  <Link
                    href={`/admin/tournaments/${t.id}`}
                    className="label-caps text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
                  >
                    Manage
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <Pagination
        pathname="/admin/tournaments"
        params={nextParams}
        page={q.page ?? 1}
        count={items.length}
        total={total}
        pageSize={q.take}
        hasNext={!!nextCursor}
        label="Tournaments"
      />
    </main>
  );
}
