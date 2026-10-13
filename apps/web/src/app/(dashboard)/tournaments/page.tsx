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
  const parsed = listQuerySchema.safeParse({
    status: rawParams.status,
    cursor: rawParams.cursor,
    take: rawParams.take,
  });
  const q = parsed.success ? parsed.data : { take: 20 };

  const { items, nextCursor } = await listTournaments(user.id, q);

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

      {/* Main Tournament List State */}
      {items.length === 0 ? (
        <div className="kinetic-glass mt-12 rounded-2xl p-16 text-center shadow-lg border border-outline-variant/30">
          <p className="text-lg text-on-surface-variant">No tournaments yet.</p>
          <Link
            href="/tournaments/new"
            prefetch={false}
            className="label-caps mt-4 inline-block text-primary hover:underline"
          >
            Create your first tournament →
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
            href={`/tournaments?cursor=${encodeURIComponent(nextCursor)}`}
            className="label-caps inline-block rounded-xl border border-primary px-6 py-3 font-semibold text-primary transition hover:bg-primary hover:text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Load more
          </Link>
        </div>
      )}
    </main>
  );
}
