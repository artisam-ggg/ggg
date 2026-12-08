import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import {
  listOrganizerGames,
  listTournaments,
  type OrganizerListPage,
} from "@/server/services/tournaments";
import {
  DASHBOARD_PAGE_SIZES,
  DEFAULT_DASHBOARD_PAGE_SIZE,
  DEFAULT_DASHBOARD_SORT,
  listQuerySchema,
  type DashboardSort,
} from "@/lib/validation/tournament";
import { TournamentListRow } from "@/components/tournament/TournamentListRow";
import { TimeZoneField } from "@/components/tournament/TimeZoneField";

const STATUS_OPTIONS = [
  { value: "DRAFT", label: "Draft" },
  { value: "ACTIVE", label: "Active" },
  { value: "FINISHED", label: "Finished" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

// Every filter the form sends; all are kept on "Load more" links.
const FILTER_KEYS = [
  "search",
  "status",
  "game",
  "asset",
  "deadlineFrom",
  "deadlineTo",
  "prizeMin",
  "prizeMax",
  "minPrice",
  "maxPrice",
] as const;

const SORT_OPTIONS: { value: DashboardSort; label: string }[] = [
  { value: "created_desc", label: "Newest first" },
  { value: "created_asc", label: "Oldest first" },
  { value: "deadline_asc", label: "Settlement deadline: soonest" },
  { value: "deadline_desc", label: "Settlement deadline: latest" },
  { value: "prize_desc", label: "Confirmed prize: highest" },
  { value: "prize_asc", label: "Confirmed prize: lowest" },
  { value: "status_asc", label: "Status: draft to cancelled" },
  { value: "status_desc", label: "Status: cancelled to draft" },
];

// View settings, not filters: kept by "Clear filters", dropped by "Reset to defaults".
const VIEW_KEYS = ["sort", "take", "tz"] as const;

function dashboardHref(params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  return query ? `/tournaments?${query}` : "/tournaments";
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function TournamentsPage({ searchParams }: PageProps) {
  const user = await requireUser("ORGANIZER");

  const rawParams = await searchParams;
  const parsed = listQuerySchema.safeParse(rawParams);
  const value = (key: string) => (typeof rawParams[key] === "string" ? rawParams[key] : "");

  // Owner scope is applied inside both services from the session user id.
  const [listResult, games] = await Promise.all([
    parsed.success
      ? listTournaments(user.id, parsed.data).then(
          (page): OrganizerListPage | "failed" => page,
          (error: unknown) => {
            console.error("Organizer dashboard list failed", error);
            return "failed" as const;
          },
        )
      : Promise.resolve(null),
    listOrganizerGames(user.id).catch(() => [] as string[]),
  ]);
  const loadFailed = listResult === "failed";
  const page = listResult && listResult !== "failed" ? listResult : null;
  const items = page?.items ?? [];
  const nextCursor = page?.nextCursor ?? null;

  const hasFilters = FILTER_KEYS.some((key) => !!value(key));
  const gameOptions =
    value("game") && !games.includes(value("game")) ? [...games, value("game")] : games;
  const sortValue = parsed.success ? parsed.data.sort : DEFAULT_DASHBOARD_SORT;
  const takeValue = parsed.success ? parsed.data.take : DEFAULT_DASHBOARD_PAGE_SIZE;
  const pageSizes: number[] = DASHBOARD_PAGE_SIZES.includes(
    takeValue as (typeof DASHBOARD_PAGE_SIZES)[number],
  )
    ? [...DASHBOARD_PAGE_SIZES]
    : [...DASHBOARD_PAGE_SIZES, takeValue].sort((a, b) => a - b);

  // URL state. A view setting is kept only if it is valid on its own, so a
  // recovery link never carries the value that caused an error.
  const viewParams: Record<string, string> = {};
  for (const key of VIEW_KEYS) {
    if (value(key) && listQuerySchema.safeParse({ [key]: value(key) }).success) {
      viewParams[key] = value(key);
    }
  }
  const currentParams: Record<string, string> = {};
  for (const key of [...FILTER_KEYS, ...VIEW_KEYS]) {
    if (value(key)) currentParams[key] = value(key);
  }
  const clearFiltersHref = dashboardHref(viewParams);
  const firstPageHref = dashboardHref(currentParams);
  const currentHref = value("cursor")
    ? dashboardHref({ ...currentParams, cursor: value("cursor") })
    : firstPageHref;
  const nextHref = nextCursor ? dashboardHref({ ...currentParams, cursor: nextCursor }) : null;
  const onLaterPage = !!value("cursor") && !page?.staleCursor;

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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-on-surface sm:col-span-2">
            Search tournaments
            <input
              className={inputClass}
              type="search"
              name="search"
              defaultValue={value("search")}
              placeholder="Tournament name, game or ID"
              maxLength={200}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Status
            <select className={inputClass} name="status" defaultValue={value("status")}>
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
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
            Currency
            <select className={inputClass} name="asset" defaultValue={value("asset")}>
              <option value="">All currencies</option>
              <option value="XLM">XLM</option>
              <option value="USDC">USDC</option>
            </select>
          </label>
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
          <div className="flex items-end pb-1 lg:col-span-1">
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
            <select className={inputClass} name="take" defaultValue={String(takeValue)}>
              {pageSizes.map((size) => (
                <option key={size} value={String(size)}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-on-surface">
            Minimum confirmed prize
            <input
              className={inputClass}
              type="number"
              name="prizeMin"
              min="0"
              step="0.0000001"
              placeholder="No minimum"
              defaultValue={value("prizeMin")}
            />
          </label>
          <label className="text-sm font-medium text-on-surface">
            Maximum confirmed prize
            <input
              className={inputClass}
              type="number"
              name="prizeMax"
              min="0"
              step="0.0000001"
              placeholder="No maximum"
              defaultValue={value("prizeMax")}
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
        </div>
        <p className="mt-3 text-xs text-on-surface-variant">
          Prize and fee ranges need a currency. Confirmed prize is the latest confirmed pool,
          including confirmed sponsorship; it is not a guaranteed final amount. Set the maximum
          entry fee to 0 to find free-entry tournaments in any currency. Prize sorting groups
          tournaments by currency. Ties are ordered newest first.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Apply
          </button>
          <Link href={clearFiltersHref} className="text-sm text-primary hover:underline">
            Clear filters
          </Link>
          <Link href="/tournaments" className="text-sm text-primary hover:underline">
            Reset to defaults
          </Link>
        </div>
        <p className="mt-2 text-xs text-on-surface-variant">
          Applying new filters or a new sort starts again from the first page. Clear filters keeps
          your sort, page size and timezone; Reset to defaults restores all of them.
        </p>
      </form>

      {/* Main Tournament List State */}
      {!parsed.success ? (
        <StatePanel
          role="alert"
          title="These filters can't be applied"
          message={parsed.error.issues[0]?.message ?? "Check the filters and try again."}
          actions={[
            { href: clearFiltersHref, label: "Clear filters" },
            { href: "/tournaments", label: "Reset to defaults" },
          ]}
        />
      ) : loadFailed ? (
        <StatePanel
          role="alert"
          title="We couldn't load your tournaments"
          message="Something went wrong on our side. Your tournaments are unchanged. Try again in a moment."
          actions={[
            { href: currentHref, label: "Try again" },
            { href: "/tournaments", label: "Reset to defaults" },
          ]}
        />
      ) : page?.staleCursor ? (
        <StatePanel
          role="status"
          title="This page is out of date"
          message="The list changed since this page link was made, or the link is not one of your pages."
          actions={[
            { href: firstPageHref, label: "Back to the first page" },
            { href: "/tournaments", label: "Reset to defaults" },
          ]}
        />
      ) : items.length === 0 ? (
        <StatePanel
          role="status"
          title={hasFilters ? "No tournaments match your filters." : "No tournaments yet."}
          actions={
            hasFilters
              ? [{ href: clearFiltersHref, label: "Clear filters to see all tournaments" }]
              : [{ href: "/tournaments/new", label: "Create your first tournament \u2192" }]
          }
        />
      ) : (
        <ol className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3" aria-label="Tournament list">
          {items.map((t, index) => (
            <li
              key={t.id}
              className="industrial-border h-full rounded-2xl bg-surface-container-low p-1.5 shadow-sm transition first:md:col-span-2 first:xl:col-span-2 hover:border-primary/40 hover:shadow-md"
            >
              <TournamentListRow t={t} featured={index === 0 && !onLaterPage} />
            </li>
          ))}
        </ol>
      )}

      {/* Pagination: cursor pages keep every filter, the sort and the page size. */}
      {(nextHref || onLaterPage) && items.length > 0 && (
        <nav aria-label="Pagination" className="mt-12 flex flex-wrap justify-center gap-4">
          {onLaterPage && (
            <Link
              href={firstPageHref}
              className="label-caps inline-block rounded-xl border border-outline-variant px-6 py-3 font-semibold text-on-surface transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
            >
              First page
            </Link>
          )}
          {nextHref && (
            <Link
              href={nextHref}
              className="label-caps inline-block rounded-xl border border-primary px-6 py-3 font-semibold text-primary transition hover:bg-primary hover:text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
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
  message?: string;
  actions: { href: string; label: string }[];
}) {
  return (
    <div
      role={role}
      className="kinetic-glass mt-12 rounded-2xl border border-outline-variant/30 p-16 text-center shadow-lg"
    >
      <p className="text-lg text-on-surface-variant">{title}</p>
      {message && <p className="mt-2 text-sm text-on-surface-variant">{message}</p>}
      <div className="mt-4 flex flex-wrap justify-center gap-6">
        {actions.map((action) => (
          <Link
            key={action.label}
            href={action.href}
            prefetch={false}
            className="label-caps inline-block text-primary hover:underline"
          >
            {action.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
