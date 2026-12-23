import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { listUsers } from "@/server/services/admin";
import { adminUserListQuerySchema } from "@/lib/validation/admin";
import { Pagination } from "@/components/admin/Pagination";
import { DateRangeFields } from "@/components/admin/DateRangeFields";

export const metadata: Metadata = { title: "Admin accounts" };

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  await requireUser("ADMIN");

  const parsed = adminUserListQuerySchema.safeParse(await searchParams);
  if (!parsed.success) {
    return (
      <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
        <h1 className="text-[32px] font-bold text-on-surface">Users</h1>
        <p role="alert" className="mt-4 text-on-surface-variant">
          Invalid user filters. Use a search of up to 100 characters, select a valid role, and check
          that the start date is on or before the end date.
        </p>
        <Link
          href="/admin/users"
          className="mt-4 inline-block text-primary underline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Reset filters
        </Link>
      </main>
    );
  }
  const q = parsed.data;

  const { items, nextCursor, total } = await listUsers(q);
  const nextParams = new URLSearchParams({ take: String(q.take) });
  if (q.search) nextParams.set("search", q.search);
  if (q.role) nextParams.set("role", q.role);
  if (q.startDate) nextParams.set("startDate", q.startDate);
  if (q.endDate) nextParams.set("endDate", q.endDate);

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
      <div className="flex items-center justify-between">
        <h1 className="text-[32px] font-bold -tracking-[0.02em] text-on-surface">Users</h1>
        <Link
          href="/admin"
          className="label-caps text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
        >
          ← Back to admin
        </Link>
      </div>

      <form
        key={JSON.stringify([q.search, q.role, q.take, q.startDate, q.endDate])}
        action="/admin/users"
        method="get"
        aria-label="Search and filter users"
        className="mt-8 flex flex-col gap-4 rounded-xl border border-outline-variant bg-surface-container-low p-5 sm:flex-row sm:flex-wrap sm:items-end"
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
        <label className="flex-1 text-sm text-on-surface">
          Search username
          <input
            type="search"
            name="search"
            defaultValue={q.search ?? ""}
            maxLength={100}
            placeholder="Enter a username"
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          />
        </label>
        <label className="text-sm text-on-surface sm:min-w-44">
          Role
          <select
            name="role"
            defaultValue={q.role ?? ""}
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          >
            <option value="">All roles</option>
            <option value="ADMIN">Admin</option>
            <option value="ORGANIZER">Organizer</option>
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
          href="/admin/users"
          className="py-3 text-center text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Clear filters
        </Link>
      </form>

      <section
        aria-label="User list"
        tabIndex={0}
        className="mt-8 overflow-x-auto focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className="w-full min-w-[540px]">
          <thead>
            <tr className="label-caps text-left text-on-surface-variant">
              <th scope="col" className="py-2 pr-4">
                Username
              </th>
              <th scope="col" className="py-2 pr-4">
                Role
              </th>
              <th scope="col" className="py-2 pr-4">
                Created
              </th>
              <th scope="col" className="py-2">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {!items.length && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-on-surface-variant">
                  {q.search || q.role || q.startDate || q.endDate
                    ? "No users match your search and filters. Try another username or role."
                    : "No users to display."}
                </td>
              </tr>
            )}
            {items.map((u) => (
              <tr key={u.id} className="text-on-surface">
                <td className="data-mono py-3 pr-4">{u.username}</td>
                <td className="py-3 pr-4">{u.role}</td>
                <td className="py-3 pr-4 text-on-surface-variant">
                  {new Date(u.createdAt).toLocaleDateString()}
                </td>
                <td className="py-3">
                  <Link
                    href={`/admin/users/${u.id}`}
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
        pathname="/admin/users"
        params={nextParams}
        page={q.page ?? 1}
        count={items.length}
        total={total}
        pageSize={q.take}
        hasNext={!!nextCursor}
        label="Users"
      />
    </main>
  );
}
