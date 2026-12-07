import Link from "next/link";
import { MAX_ADMIN_PAGE } from "@/lib/validation/pagination";

export function Pagination({
  pathname,
  params,
  page,
  count,
  total,
  pageSize,
  hasNext,
  label,
  pageParam = "page",
}: {
  pathname: string;
  params: URLSearchParams;
  page: number;
  count: number;
  total?: number | undefined;
  pageSize: number;
  hasNext: boolean;
  label: string;
  pageParam?: string;
}) {
  const href = (target: number) => {
    const next = new URLSearchParams(params);
    next.delete("cursor");
    if (target === 1) next.delete(pageParam);
    else next.set(pageParam, String(target));
    const query = next.toString();
    return `${pathname}${query ? `?${query}` : ""}`;
  };
  const linkClass =
    "rounded-lg border border-outline-variant px-4 py-2 text-sm text-primary hover:border-primary focus-visible:outline-2 focus-visible:outline-primary";
  const totalPages = total === undefined ? undefined : Math.max(1, Math.ceil(total / pageSize));
  const lastPage = totalPages === undefined ? undefined : Math.min(totalPages, MAX_ADMIN_PAGE);
  const pages =
    lastPage === undefined
      ? []
      : lastPage <= 7
        ? Array.from({ length: lastPage }, (_, index) => index + 1)
        : [
            ...new Set([
              1,
              lastPage,
              ...Array.from({ length: 5 }, (_, index) => Math.min(page, lastPage) - 2 + index),
            ]),
          ]
            .filter((value) => value >= 1 && value <= lastPage)
            .sort((a, b) => a - b);

  return (
    <nav
      aria-label={`${label} pagination`}
      className="mt-5 flex flex-wrap items-center justify-between gap-4"
    >
      <p className="text-sm text-on-surface-variant" aria-live="polite">
        Page {page}
        {totalPages !== undefined ? ` of ${totalPages}` : ""} · {count}{" "}
        {count === 1 ? "record" : "records"} on this page
        {total !== undefined ? ` · ${total} total records` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {page > 1 && (
          <Link href={href(1)} className={linkClass}>
            First page
          </Link>
        )}
        {page > 1 ? (
          <Link href={href(page - 1)} rel="prev" className={linkClass}>
            Previous
          </Link>
        ) : (
          <span aria-disabled="true" className={`${linkClass} opacity-40`}>
            Previous
          </span>
        )}
        {pages.map((value, index) => (
          <span key={value} className="contents">
            {index > 0 && value - pages[index - 1]! > 1 && (
              <span aria-hidden="true" className="px-1 text-on-surface-variant">
                …
              </span>
            )}
            <Link
              href={href(value)}
              aria-label={`Go to page ${value}`}
              aria-current={value === page ? "page" : undefined}
              className={`${linkClass} ${value === page ? "border-primary bg-primary/10 font-semibold" : ""}`}
            >
              {value}
            </Link>
          </span>
        ))}
        {(lastPage === undefined ? hasNext : page < lastPage) && page < MAX_ADMIN_PAGE ? (
          <Link href={href(page + 1)} rel="next" className={linkClass}>
            Next
          </Link>
        ) : (
          <span aria-disabled="true" className={`${linkClass} opacity-40`}>
            Next
          </span>
        )}
        {lastPage !== undefined && page < lastPage && (
          <Link href={href(lastPage)} className={linkClass}>
            Last page
          </Link>
        )}
      </div>
      {lastPage !== undefined && lastPage > 7 && (
        <form
          key={page}
          action={pathname}
          method="get"
          aria-label={`Choose ${label.toLowerCase()} page`}
          className="flex items-center gap-2 text-sm text-on-surface"
        >
          {[...params.entries()]
            .filter(([key]) => key !== pageParam && key !== "cursor")
            .map(([key, value], index) => (
              <input key={index} type="hidden" name={key} value={value} />
            ))}
          <label className="flex items-center gap-2">
            Go to page
            <input
              type="number"
              name={pageParam}
              min={1}
              max={lastPage}
              defaultValue={Math.min(page, lastPage)}
              required
              className="w-24 rounded-lg border border-outline-variant bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-primary"
            />
          </label>
          <button type="submit" className={linkClass}>
            Go
          </button>
        </form>
      )}
    </nav>
  );
}
