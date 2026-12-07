import Link from "next/link";
import {
  activityQueryParams,
  activityRoles,
  type AdminActivityQuery,
} from "@/lib/validation/admin-activity";

const options = {
  wallets: { status: ["CONNECTED", "ON_CHAIN_ACTIVITY"], activity: ["WALLET_SIGNUP"] },
  registrations: { status: ["CONFIRMED"], activity: ["REGISTERED"] },
  submissions: { status: ["SUBMITTED"], activity: ["JOIN_SUBMITTED"] },
  events: {
    status: ["CONFIRMED"],
    activity: [
      "REGISTERED",
      "FINALIZED",
      "CANCELLED",
      "REFUND_CLAIMED",
      "PRIZE_FUNDED",
      "SPONSOR_REFUNDED",
    ],
  },
  analytics: {
    status: ["REPORTED", "CONFIRMED", "SUBMITTED", "SUCCESS", "FAILED"],
    activity: [
      "wallet_connected",
      "wallet_signed_up",
      "wallet_transaction_succeeded",
      "$pageview",
      "$pageleave",
    ],
  },
};
const labels = { status: "Status", role: "Role", activity: "Activity" } as const;
const inputClass =
  "mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary";
const pretty = (value: string) =>
  value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

export function ActivityFilters({ query: q }: { query: AdminActivityQuery }) {
  const href = (query: Partial<AdminActivityQuery>) =>
    `/admin/activity?${activityQueryParams({ ...query, page: undefined })}`;
  const chips: { label: string; href: string }[] = [];
  for (const key of ["search", "startDate", "endDate"] as const) {
    if (q[key])
      chips.push({
        label: `${{ search: "Search", startDate: "From (UTC)", endDate: "Through (UTC)" }[key]}: ${q[key]}`,
        href: href({ ...q, [key]: "", cursor: undefined }),
      });
  }
  for (const key of ["status", "role", "activity"] as const) {
    for (const value of q[key])
      chips.push({
        label: `${labels[key]}: ${pretty(value)}`,
        href: href({
          ...q,
          [key]: q[key].filter((selected) => selected !== value),
          cursor: undefined,
        }),
      });
  }
  if (q.source === "analytics" && !q.startDate && !q.endDate && q.days !== 30) {
    chips.push({ label: `Last ${q.days} days`, href: href({ ...q, days: 30, cursor: undefined }) });
  }
  return (
    <section
      aria-label="Activity filters"
      className="mt-6 rounded-xl border border-outline-variant bg-surface-container-low p-5"
    >
      <form action="/admin/activity" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="source" value={q.source} />
        <label className="text-sm text-on-surface sm:col-span-2">
          {q.source === "events"
            ? "Search tournament or transaction hash"
            : q.source === "wallets"
              ? "Search name, email, contact, wallet, or hash"
              : "Search name, email, contact, wallet, tournament, or hash"}
          <input
            name="search"
            type="search"
            maxLength={120}
            defaultValue={q.search}
            className={inputClass}
          />
        </label>
        <label className="text-sm text-on-surface">
          From date (UTC)
          <input name="startDate" type="date" defaultValue={q.startDate} className={inputClass} />
        </label>
        <label className="text-sm text-on-surface">
          Through date (UTC)
          <input name="endDate" type="date" defaultValue={q.endDate} className={inputClass} />
        </label>
        {(["status", "role", "activity"] as const).map((key) => {
          const values = [
            ...new Set([...(key === "role" ? activityRoles : options[q.source][key]), ...q[key]]),
          ];
          return (
            <details
              key={key}
              className="self-start rounded-lg border border-outline-variant bg-surface text-sm text-on-surface"
            >
              <summary className="cursor-pointer p-3 focus-visible:outline-2 focus-visible:outline-primary">
                {labels[key]} {q[key].length ? `(${q[key].length} selected)` : "(all)"}
              </summary>
              <fieldset className="max-h-60 space-y-2 overflow-auto px-3 pb-3">
                <legend className="sr-only">Select {labels[key].toLowerCase()} filters</legend>
                {values.map((value) => (
                  <label key={value} className="flex cursor-pointer items-start gap-2 py-1">
                    <input
                      type="checkbox"
                      name={key}
                      value={value}
                      defaultChecked={q[key].includes(value)}
                      className="mt-1 accent-primary"
                    />
                    {pretty(value)}
                  </label>
                ))}
              </fieldset>
            </details>
          );
        })}
        <label className="text-sm text-on-surface">
          Rows
          <select name="take" defaultValue={q.take} className={inputClass}>
            {[...new Set([10, 25, 50, 100, q.take])]
              .sort((a, b) => a - b)
              .map((take) => (
                <option key={take} value={take}>
                  {take}
                </option>
              ))}
          </select>
        </label>
        {q.source === "analytics" && (
          <label className="text-sm text-on-surface">
            Last days (without a date range)
            <input
              name="days"
              type="number"
              min="1"
              max="365"
              defaultValue={q.days}
              className={inputClass}
            />
          </label>
        )}
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm text-on-primary">
            Apply filters
          </button>
          <Link
            href={href({ source: q.source, take: q.take })}
            className="text-sm text-primary underline"
          >
            Clear all filters
          </Link>
          <p className="text-xs text-on-surface-variant">
            Choose multiple values within each filter. Filters combine to narrow results.
          </p>
        </div>
      </form>
      {chips.length > 0 && (
        <div aria-label="Selected filters" className="mt-5 border-t border-outline-variant pt-4">
          <p className="mb-2 text-xs text-on-surface-variant">Selected filters</p>
          <div className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <Link
                key={chip.label}
                href={chip.href}
                aria-label={`Remove ${chip.label}`}
                className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                {chip.label}{" "}
                <span aria-hidden="true" className="ml-2">
                  ×
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
