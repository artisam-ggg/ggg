import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { listTournaments } from "@/server/services/tournaments";
import { listQuerySchema } from "@/lib/validation/tournament";
import { TournamentListRow } from "@/components/tournament/TournamentListRow";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function TournamentsPage({ searchParams }: PageProps) {
  const user = await requireUser("ORGANIZER");

  const rawParams = await searchParams;
  const parsed = listQuerySchema.safeParse(rawParams);
  const q = parsed.success ? parsed.data : { take: 20 };
  const { items, nextCursor } = parsed.success
    ? await listTournaments(user.id, q)
    : { items: [], nextCursor: null };
  const filterKeys = ["search", "dateFrom", "dateTo", "minPrice", "maxPrice", "asset"] as const;
  const hasFilters = filterKeys.some((key) => !!rawParams[key]) || !!rawParams.status;
  const value = (key: string) => (typeof rawParams[key] === "string" ? rawParams[key] : "");
  const nextParams = new URLSearchParams();
  for (const key of [...filterKeys, "status", "take"]) {
    if (value(key)) nextParams.set(key, value(key));
  }
  if (nextCursor) nextParams.set("cursor", nextCursor);
  const inputClass =
    "mt-2 w-full min-w-0 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:py-16 md:px-(--spacing-margin-desktop)">
      {/* Header Panel with Navigation Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-outline-variant/70 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[32px] font-bold -tracking-[0.02em] text-on-surface">
              Tournaments
            </h1>
            <span className="label-caps rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary border border-primary/20">
              Organizer
            </span>
          </div>
          <p className="label-caps mt-1 text-xs text-on-surface-variant">Organizer Dashboard</p>
        </div>

        <div className="flex items-center gap-4">
          <Link
            href="/tournaments/new"
            prefetch={false}
            className="label-caps inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 font-bold text-on-primary shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            <span>+</span>
            <span>New Tournament</span>
          </Link>
        </div>
      </div>

      <form
        action="/tournaments"
        method="get"
        aria-label="Tournament filters"
        className="mt-8 rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5"
      >
        {value("status") && <input type="hidden" name="status" value={value("status")} />}
        {value("take") && <input type="hidden" name="take" value={value("take")} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-medium text-on-surface sm:col-span-2 lg:col-span-1">
            Search tournaments
            <input
              className={inputClass}
              type="search"
              name="search"
              defaultValue={value("search")}
              placeholder="Tournament or game name"
              maxLength={200}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Created date from (UTC)
            <input
              className={inputClass}
              type="date"
              name="dateFrom"
              defaultValue={value("dateFrom")}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Created date to (UTC)
            <input
              className={inputClass}
              type="date"
              name="dateTo"
              defaultValue={value("dateTo")}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Minimum entry fee
            <input
              className={inputClass}
              type="number"
              name="minPrice"
              min="0"
              step="0.0000001"
              placeholder="No minimum"
              defaultValue={value("minPrice")}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Maximum entry fee
            <input
              className={inputClass}
              type="number"
              name="maxPrice"
              min="0"
              step="0.0000001"
              placeholder="No maximum"
              defaultValue={value("maxPrice")}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Currency
            <select className={inputClass} name="asset" defaultValue={value("asset")}>
              <option value="">All currencies</option>
              <option value="XLM">XLM</option>
              <option value="USDC">USDC</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-on-surface-variant">
          Entry fees are in the currency of each tournament. Set the maximum to 0 for free entry.
        </p>
        {!parsed.success && (
          <p role="alert" className="mt-3 text-sm text-red-400">
            {parsed.error.issues[0]?.message}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Apply filters
          </button>
          <Link href="/tournaments" className="text-sm text-primary hover:underline">
            Clear filters
          </Link>
        </div>
      </form>

      {/* Main Tournament List State */}
      {!parsed.success ? null : items.length === 0 ? (
        <div className="kinetic-glass mt-12 rounded-2xl p-16 text-center shadow-lg border border-outline-variant/30">
          <p className="text-lg text-on-surface-variant">
            {hasFilters ? "No tournaments match your filters." : "No tournaments yet."}
          </p>
          <Link
            href={hasFilters ? "/tournaments" : "/tournaments/new"}
            prefetch={false}
            className="label-caps mt-4 inline-block text-primary hover:underline"
          >
            {hasFilters
              ? "Clear filters to see all tournaments"
              : "Create your first tournament \u2192"}
          </Link>
        </div>
      ) : (
        <ol className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3" aria-label="Tournament list">
          {items.map((t, index) => (
            <li
              key={t.id}
              className="industrial-border h-full rounded-2xl bg-surface-container-low p-1.5 shadow-sm transition first:md:col-span-2 first:xl:col-span-2 hover:border-primary/40 hover:shadow-md"
            >
              <TournamentListRow t={t} featured={index === 0} />
            </li>
          ))}
        </ol>
      )}

      {/* Pagination View Wrapper */}
      {nextCursor && (
        <div className="mt-12 text-center">
          <Link
            href={`/tournaments?${nextParams.toString()}`}
            className="label-caps inline-block rounded-xl border border-primary px-6 py-3 font-semibold text-primary transition hover:bg-primary hover:text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Load more
          </Link>
        </div>
      )}
    </main>
  );
}
