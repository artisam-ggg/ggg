import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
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

export const metadata: Metadata = { title: "Organizer dashboard" };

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
  { value: "deadline_asc", label: "Deadline: soonest" },
  { value: "deadline_desc", label: "Deadline: latest" },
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

  // Filters inside "More filters", counted on its badge so a closed panel still shows them.
  const advancedCount = FILTER_KEYS.filter((key) => key !== "search" && !!value(key)).length;

  const fieldClass =
    "min-h-11 w-full min-w-0 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface focus-visible:outline-2 focus-visible:outline-primary";
  const labelClass = "block text-xs font-medium text-on-surface-variant";
  // A min/max pair under one visible caption; each input keeps its full accessible name.
  const rangeGroup = (
    caption: string,
    inputs: { name: string; label: string; placeholder: string; type: "number" | "date" }[],
    wide = false,
  ) => (
    <fieldset className={`col-span-2 min-w-0 ${wide ? "" : "lg:col-span-1"}`}>
      <legend className={labelClass}>{caption}</legend>
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {inputs.map((input, index) => (
          <span key={input.name} className="contents">
            {index > 0 && (
              <span aria-hidden="true" className="text-on-surface-variant">
                &ndash;
              </span>
            )}
            <label className="min-w-0">
              <span className="sr-only">{input.label}</span>
              <input
                className={fieldClass}
                type={input.type}
                name={input.name}
                defaultValue={value(input.name)}
                {...(input.type === "number"
                  ? { inputMode: "decimal" as const, min: "0", step: "0.0000001" }
                  : {})}
                placeholder={input.placeholder}
              />
            </label>
          </span>
        ))}
      </div>
    </fieldset>
  );

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:py-16 md:px-(--spacing-margin-desktop)">
      {/* Header Panel with Navigation Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-outline-variant/70 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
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
        className="mt-6 rounded-2xl border border-outline-variant/50 bg-surface-container-low p-3 sm:p-4"
      >
        <div className="grid gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:items-center">
          <div className="flex gap-2 lg:contents">
            <label htmlFor="dashboard-search" className="relative min-w-0 flex-1 lg:order-1">
              <span className="sr-only">Search tournaments</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-on-surface-variant"
              />
              <input
                id="dashboard-search"
                className={`${fieldClass} pl-9`}
                type="search"
                name="search"
                defaultValue={value("search")}
                placeholder="Name, game or ID"
                maxLength={200}
              />
            </label>
            <button
              type="submit"
              className="min-h-11 shrink-0 rounded-lg bg-primary px-5 text-sm font-bold text-on-primary focus-visible:outline-2 focus-visible:outline-acid-yellow lg:order-4"
            >
              Apply
            </button>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 lg:contents">
            <label htmlFor="dashboard-sort" className="min-w-0 lg:order-2">
              <span className="sr-only">Sort by</span>
              <select
                id="dashboard-sort"
                className={fieldClass}
                name="sort"
                defaultValue={sortValue}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor="dashboard-page-size" className="lg:order-3">
              <span className="sr-only">Per page</span>
              <select
                id="dashboard-page-size"
                className={fieldClass}
                name="take"
                defaultValue={String(takeValue)}
              >
                {pageSizes.map((size) => (
                  <option key={size} value={String(size)}>
                    {size} per page
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="relative mt-2 sm:mt-3">
          <details className="group" open={!parsed.success || undefined}>
            <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 rounded-lg focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-on-surface">
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                More filters
                {advancedCount > 0 && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">
                    {advancedCount}
                    <span className="sr-only"> active</span>
                  </span>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                />
              </span>
            </summary>

            <div className="mt-2 grid grid-cols-2 gap-3 border-t border-outline-variant/50 pt-3 lg:grid-cols-4">
              <label htmlFor="dashboard-status" className="col-span-2 min-w-0 lg:col-span-1">
                <span className={labelClass}>Status</span>
                <select
                  id="dashboard-status"
                  className={`${fieldClass} mt-1`}
                  name="status"
                  defaultValue={value("status")}
                >
                  <option value="">All statuses</option>
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="dashboard-game" className="min-w-0">
                <span className={labelClass}>Game</span>
                <select
                  id="dashboard-game"
                  className={`${fieldClass} mt-1`}
                  name="game"
                  defaultValue={value("game")}
                >
                  <option value="">All games</option>
                  {gameOptions.map((game) => (
                    <option key={game} value={game}>
                      {game}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="dashboard-asset" className="min-w-0">
                <span className={labelClass}>Currency</span>
                <select
                  id="dashboard-asset"
                  className={`${fieldClass} mt-1`}
                  name="asset"
                  defaultValue={value("asset")}
                >
                  <option value="">All currencies</option>
                  <option value="XLM">XLM</option>
                  <option value="USDC">USDC</option>
                </select>
              </label>
              {rangeGroup("Confirmed prize", [
                {
                  name: "prizeMin",
                  label: "Minimum confirmed prize",
                  placeholder: "Min",
                  type: "number",
                },
                {
                  name: "prizeMax",
                  label: "Maximum confirmed prize",
                  placeholder: "Max",
                  type: "number",
                },
              ])}
              {rangeGroup("Entry fee", [
                {
                  name: "minPrice",
                  label: "Minimum entry fee",
                  placeholder: "Min",
                  type: "number",
                },
                {
                  name: "maxPrice",
                  label: "Maximum entry fee",
                  placeholder: "Max",
                  type: "number",
                },
              ])}
              {rangeGroup(
                "Settlement deadline",
                [
                  {
                    name: "deadlineFrom",
                    label: "Settlement deadline from",
                    placeholder: "From",
                    type: "date",
                  },
                  {
                    name: "deadlineTo",
                    label: "Settlement deadline to",
                    placeholder: "To",
                    type: "date",
                  },
                ],
                true,
              )}
              <div className="col-span-2 space-y-1 text-xs text-on-surface-variant lg:col-span-4">
                <p>
                  <TimeZoneField value={value("tz")} />
                </p>
                <p>
                  Prize and fee ranges need a currency. Confirmed prize is the latest confirmed
                  pool, including confirmed sponsorship; it is not a guaranteed final amount. Set
                  the maximum entry fee to 0 to find free-entry tournaments in any currency. Prize
                  sorting groups tournaments by currency. Ties are ordered newest first.
                </p>
                <p>
                  Applying new filters or a new sort starts again from the first page. Clear filters
                  keeps your sort, page size and timezone; Reset to defaults restores all of them.
                </p>
              </div>
            </div>
          </details>

          <div className="flex flex-wrap gap-x-4 sm:absolute sm:right-0 sm:top-0 sm:h-11 sm:items-center">
            <Link
              href={clearFiltersHref}
              prefetch={false}
              className="inline-flex min-h-9 items-center text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Clear filters
            </Link>
            <Link
              href="/tournaments"
              prefetch={false}
              className="inline-flex min-h-9 items-center text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Reset to defaults
            </Link>
          </div>
        </div>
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
