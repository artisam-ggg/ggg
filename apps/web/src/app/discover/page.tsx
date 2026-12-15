import Link from "next/link";
import { TimeZoneField } from "@/components/tournament/TimeZoneField";
import { PublicTournamentCard } from "@/components/tournament/PublicTournamentCard";
import {
  DEFAULT_PUBLIC_PAGE_SIZE,
  DEFAULT_PUBLIC_SORT,
  PUBLIC_PAGE_SIZES,
  publicDirectoryQuerySchema,
  type PublicSort,
} from "@/lib/validation/public-directory";
import {
  listPublicTournaments,
  type PublicDirectoryPage,
} from "@/server/services/public-directory";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Discover tournaments — GGG",
  description: "Browse listed Testnet tournaments that are open for joining.",
};

// Every filter the form sends; all are kept on page links.
const FILTER_KEYS = [
  "search",
  "game",
  "organizer",
  "asset",
  "free",
  "feeMin",
  "feeMax",
  "prizeMin",
  "prizeMax",
  "deadlineFrom",
  "deadlineTo",
] as const;

// View settings, not filters: kept by "Clear filters", dropped by "Reset to defaults".
const VIEW_KEYS = ["sort", "pageSize", "tz"] as const;

const SORT_OPTIONS: { value: PublicSort; label: string }[] = [
  { value: "deadline_asc", label: "Settlement deadline: soonest" },
  { value: "deadline_desc", label: "Settlement deadline: latest" },
  { value: "created_desc", label: "Newest first" },
  { value: "prize_desc", label: "Prize pool: highest" },
  { value: "prize_asc", label: "Prize pool: lowest" },
  { value: "fee_asc", label: "Entry fee: lowest" },
  { value: "fee_desc", label: "Entry fee: highest" },
  { value: "name_asc", label: "Name: A to Z" },
  { value: "game_asc", label: "Game: A to Z" },
  { value: "organizer_asc", label: "Organizer: A to Z" },
];

function discoverHref(params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  return query ? `/discover?${query}` : "/discover";
}

/** Options for a select, keeping a submitted value that is no longer offered. */
function withCurrent(options: string[], current: string): string[] {
  return current && !options.some((option) => option.toLowerCase() === current.toLowerCase())
    ? [...options, current]
    : options;
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Month 2 #441: anonymous public tournament discovery. Server-rendered with a
 * GET form, so search, filters, sorting and paging work without JavaScript and
 * every result page has a shareable URL. Eligibility and the field allowlist
 * are enforced in the directory service (#440).
 */
export default async function DiscoverPage({ searchParams }: PageProps) {
  const rawParams = await searchParams;
  const value = (key: string) => (typeof rawParams[key] === "string" ? rawParams[key] : "");
  const parsed = publicDirectoryQuerySchema.safeParse(rawParams);

  const result: PublicDirectoryPage | "failed" | null = parsed.success
    ? await listPublicTournaments(parsed.data).catch((error: unknown) => {
        console.error("Public tournament directory failed", error);
        return "failed" as const;
      })
    : null;
  const loadFailed = result === "failed";
  const page = result && result !== "failed" ? result : null;
  const items = page?.items ?? [];
  const total = page?.total ?? 0;

  const timeZone = parsed.success ? parsed.data.tz : "UTC";
  const sortValue = parsed.success ? parsed.data.sort : DEFAULT_PUBLIC_SORT;
  const sizeValue = parsed.success ? parsed.data.pageSize : DEFAULT_PUBLIC_PAGE_SIZE;
  const pageSizes: number[] = PUBLIC_PAGE_SIZES.includes(
    sizeValue as (typeof PUBLIC_PAGE_SIZES)[number],
  )
    ? [...PUBLIC_PAGE_SIZES]
    : [...PUBLIC_PAGE_SIZES, sizeValue].sort((a, b) => a - b);
  const gameOptions = withCurrent(page?.facets.games ?? [], value("game"));
  const organizerOptions = withCurrent(page?.facets.organizers ?? [], value("organizer"));
  const hasFilters = FILTER_KEYS.some((key) => !!value(key));

  // URL state. A view setting is kept only if it is valid on its own, so a
  // recovery link never carries the value that caused an error.
  const viewParams: Record<string, string> = {};
  for (const key of VIEW_KEYS) {
    if (value(key) && publicDirectoryQuerySchema.safeParse({ [key]: value(key) }).success) {
      viewParams[key] = value(key);
    }
  }
  const currentParams: Record<string, string> = {};
  for (const key of [...FILTER_KEYS, ...VIEW_KEYS]) {
    if (value(key)) currentParams[key] = value(key);
  }
  const pageHref = (n: number) =>
    discoverHref(n > 1 ? { ...currentParams, page: String(n) } : currentParams);
  const clearFiltersHref = discoverHref(viewParams);
  const currentPage = page?.page ?? 1;
  const totalPages = page?.totalPages ?? 0;

  const inputClass =
    "mt-2 min-h-11 w-full min-w-0 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2.5 text-sm text-on-surface focus-visible:outline-2 focus-visible:outline-primary";
  const amountInput = (name: string, label: string, placeholder: string) => (
    <label className="text-sm font-medium text-on-surface">
      {label}
      <input
        className={inputClass}
        type="number"
        inputMode="decimal"
        name={name}
        min="0"
        step="0.0000001"
        placeholder={placeholder}
        defaultValue={value(name)}
      />
    </label>
  );

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop) md:py-16">
      <div className="border-b border-outline-variant/70 pb-6">
        <Link
          href="/"
          className="text-sm text-on-surface-variant hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
        >
          ← Home
        </Link>
        <h1 className="mt-4 text-[32px] font-bold -tracking-[0.02em] text-on-surface">
          Discover tournaments
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-on-surface-variant">
          Testnet only. These are tournaments their organizers chose to list that are open for
          joining now. Amounts are Testnet tokens, and the prize pool is the latest confirmed
          amount, not a guaranteed payout. No account or wallet is needed to browse.
        </p>
      </div>

      <form
        role="search"
        action="/discover"
        method="get"
        aria-label="Tournament filters"
        className="mt-8 rounded-2xl border border-outline-variant/50 bg-surface-container-low p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-on-surface sm:col-span-2">
            Search tournaments
            <input
              className={inputClass}
              type="search"
              name="search"
              defaultValue={value("search")}
              placeholder="Tournament name, game or organizer"
              maxLength={200}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Game
            <select className={inputClass} name="game" defaultValue={value("game")}>
              <option value="">All games</option>
              {gameOptions.map((game) => (
                <option key={game} value={game}>
                  {game}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-on-surface">
            Organizer
            <select className={inputClass} name="organizer" defaultValue={value("organizer")}>
              <option value="">All organizers</option>
              {organizerOptions.map((organizer) => (
                <option key={organizer} value={organizer}>
                  {organizer}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-on-surface">
            Currency
            <select className={inputClass} name="asset" defaultValue={value("asset")}>
              <option value="">All currencies</option>
              <option value="XLM">XLM</option>
              <option value="USDC">USDC</option>
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-3 self-end text-sm font-medium text-on-surface">
            <input
              type="checkbox"
              name="free"
              value="1"
              defaultChecked={["1", "true", "on"].includes(value("free"))}
              className="size-5 accent-primary focus-visible:outline-2 focus-visible:outline-primary"
            />
            Free entry only
          </label>
          {amountInput("feeMin", "Minimum entry fee", "No minimum")}
          {amountInput("feeMax", "Maximum entry fee", "No maximum")}
          {amountInput("prizeMin", "Minimum prize pool", "No minimum")}
          {amountInput("prizeMax", "Maximum prize pool", "No maximum")}
          <label className="text-sm font-medium text-on-surface">
            Settlement deadline from
            <input
              className={inputClass}
              type="date"
              name="deadlineFrom"
              defaultValue={value("deadlineFrom")}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Settlement deadline to
            <input
              className={inputClass}
              type="date"
              name="deadlineTo"
              defaultValue={value("deadlineTo")}
            />
          </label>
          <div className="flex items-end pb-1 sm:col-span-2">
            <TimeZoneField value={value("tz")} />
          </div>
          <label className="text-sm font-medium text-on-surface">
            Sort by
            <select className={inputClass} name="sort" defaultValue={sortValue}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-on-surface">
            Per page
            <select className={inputClass} name="pageSize" defaultValue={String(sizeValue)}>
              {pageSizes.map((size) => (
                <option key={size} value={String(size)}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-on-surface-variant">
          Prize and fee ranges need a currency; &ldquo;Free entry only&rdquo; works in any currency.
          Ranges include both ends. Prize and fee sorting group tournaments by currency.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Apply
          </button>
          <Link
            href={clearFiltersHref}
            prefetch={false}
            className="text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Clear filters
          </Link>
          <Link
            href="/discover"
            prefetch={false}
            className="text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Reset to defaults
          </Link>
        </div>
        <p className="mt-2 text-xs text-on-surface-variant">
          Applying filters or a new sort starts again from the first page. Clear filters keeps your
          sort, page size and timezone; Reset to defaults restores all of them.
        </p>
      </form>

      {!parsed.success ? (
        <StatePanel
          role="alert"
          title="These filters can't be applied"
          message={parsed.error.issues[0]?.message ?? "Check the filters and try again."}
          actions={[
            { href: clearFiltersHref, label: "Clear filters" },
            { href: "/discover", label: "Reset to defaults" },
          ]}
        />
      ) : loadFailed ? (
        <StatePanel
          role="alert"
          title="We couldn't load tournaments"
          message="Something went wrong on our side. Try again in a moment."
          actions={[
            { href: pageHref(parsed.data.page), label: "Try again" },
            { href: "/discover", label: "Reset to defaults" },
          ]}
        />
      ) : total === 0 ? (
        <StatePanel
          role="status"
          title={
            hasFilters
              ? "No open tournaments match your filters."
              : "No open tournaments right now."
          }
          message={
            hasFilters
              ? undefined
              : "Listed tournaments appear here once they are live on Testnet. If someone shared a tournament link with you, open it to join."
          }
          actions={hasFilters ? [{ href: clearFiltersHref, label: "Clear filters" }] : []}
        />
      ) : items.length === 0 ? (
        <StatePanel
          role="status"
          title="This page is past the end of the results."
          message="Tournaments may have filled up or closed since this link was made."
          actions={[{ href: pageHref(1), label: "Back to the first page" }]}
        />
      ) : (
        <>
          <p role="status" className="mt-8 text-sm text-on-surface-variant">
            {total === 1 ? "1 open tournament" : `${total} open tournaments`}
          </p>
          <ul
            aria-label="Open tournaments"
            className="mt-4 grid gap-6 md:grid-cols-2 xl:grid-cols-3"
          >
            {items.map((t) => (
              <li key={t.id} className="h-full">
                <PublicTournamentCard t={t} timeZone={timeZone} />
              </li>
            ))}
          </ul>
        </>
      )}

      {items.length > 0 && totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-12 flex flex-wrap items-center justify-center gap-4"
        >
          {currentPage > 1 && (
            <Link
              href={pageHref(currentPage - 1)}
              prefetch={false}
              className="label-caps inline-block min-h-11 rounded-xl border border-outline-variant px-6 py-3 font-semibold text-on-surface transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
            >
              Previous page
            </Link>
          )}
          <span className="text-sm text-on-surface-variant" aria-current="page">
            Page {currentPage} of {totalPages}
          </span>
          {currentPage < totalPages && (
            <Link
              href={pageHref(currentPage + 1)}
              prefetch={false}
              className="label-caps inline-block min-h-11 rounded-xl border border-primary px-6 py-3 font-semibold text-primary transition hover:bg-primary hover:text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
            >
              Next page
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}

function StatePanel({
  role,
  title,
  message,
  actions,
}: {
  role: "alert" | "status";
  title: string;
  message?: string | undefined;
  actions: { href: string; label: string }[];
}) {
  return (
    <div
      role={role}
      className="kinetic-glass mt-12 rounded-2xl border border-outline-variant/30 p-8 text-center shadow-lg md:p-16"
    >
      <p className="text-lg text-on-surface-variant">{title}</p>
      {message && <p className="mt-2 text-sm text-on-surface-variant">{message}</p>}
      {actions.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-center gap-6">
          {actions.map((action) => (
            <Link
              key={action.label}
              href={action.href}
              prefetch={false}
              className="label-caps inline-block text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            >
              {action.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
