import Link from "next/link";
import { MAX_ADMIN_PAGE } from "@/lib/validation/pagination";

export function Pagination({
  pathname,
  params,
  page,
  count,
  hasNext,
  label,
  pageParam = "page",
}: {
  pathname: string;
  params: URLSearchParams;
  page: number;
  count: number;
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

  return (
    <nav
      aria-label={`${label} pagination`}
      className="mt-5 flex flex-wrap items-center justify-between gap-4"
    >
      <p className="text-sm text-on-surface-variant" aria-live="polite">
        Page {page} · {count} {count === 1 ? "record" : "records"} on this page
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
        {hasNext && page < MAX_ADMIN_PAGE ? (
          <Link href={href(page + 1)} rel="next" className={linkClass}>
            Next
          </Link>
        ) : (
          <span aria-disabled="true" className={`${linkClass} opacity-40`}>
            Next
          </span>
        )}
      </div>
    </nav>
  );
}
