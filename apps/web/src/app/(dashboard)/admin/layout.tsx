import type { Metadata } from "next";
import { requireUser } from "@/lib/auth-guards";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireUser("ADMIN");
  // Block this whole subtree from analytics autocapture and session replay.
  return (
    <div data-admin-private className="ph-no-capture">
      <nav
        aria-label="Administration"
        className="mx-auto flex max-w-(--spacing-container-max) flex-wrap gap-5 px-4 pt-6 text-sm text-primary md:px-(--spacing-margin-desktop)"
      >
        <Link href="/admin">Overview</Link>
        <Link href="/admin/activity?source=wallets">Wallet signups</Link>
        <Link href="/admin/activity">Activity</Link>
        <Link href="/admin/users">Accounts</Link>
        <Link href="/admin/tournaments">Tournaments</Link>
        <Link href="/admin/notices">Email notices</Link>
      </nav>
      {children}
    </div>
  );
}
