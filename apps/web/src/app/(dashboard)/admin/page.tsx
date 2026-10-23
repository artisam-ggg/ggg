import { requireUser } from "@/lib/auth-guards";
import { getAdminOverview } from "@/server/services/admin";
import Link from "next/link";
import { getWalletSignupOverview, listWalletSignups } from "@/server/services/wallet-signups";
import { adminActivityQuerySchema } from "@/lib/validation/admin-activity";
import { ReportExportButtons } from "@/components/admin/ReportExportButtons";

export default async function AdminPage() {
  await requireUser("ADMIN");
  const [o, walletOverview, wallets] = await Promise.all([
    getAdminOverview(),
    getWalletSignupOverview(),
    listWalletSignups(adminActivityQuerySchema.parse({ source: "wallets", take: 10 })),
  ]);

  return (
    <main className="mx-auto max-w-(--spacing-container-max) px-4 py-12 md:px-(--spacing-margin-desktop)">
      {/* Header with title */}
      <div className="flex items-center justify-between">
        <h1 className="text-[32px] font-bold -tracking-[0.02em] text-on-surface">Admin</h1>
        <Link href="/admin/activity" className="label-caps text-primary hover:underline">
          View activity
        </Link>
      </div>

      <section aria-label="Wallet signup summary" className="mt-8 grid gap-4 md:grid-cols-3">
        <Link href="/admin/activity?source=wallets" className="glass-panel rounded-xl p-6">
          <p className="label-caps text-on-surface-variant">Unique wallet signups</p>
          <p className="data-mono mt-2 text-3xl text-acid-yellow">{walletOverview.total}</p>
        </Link>
        <div className="glass-panel rounded-xl p-6">
          <p className="label-caps text-on-surface-variant">Wallets with on-chain activity</p>
          <p className="data-mono mt-2 text-3xl text-acid-yellow">{walletOverview.confirmed}</p>
        </div>
        <div className="glass-panel rounded-xl p-6">
          <p className="label-caps text-on-surface-variant">Account registrations</p>
          <p className="data-mono mt-2 text-3xl text-acid-yellow">{o.userCount}</p>
        </div>
      </section>
      <section aria-label="Wallet profiles" className="mt-8">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-on-surface">Wallet profiles</h2>
          <Link href="/admin/activity?source=wallets" className="text-primary hover:underline">
            View all / export
          </Link>
        </div>
        <p className="mb-4 text-sm text-on-surface-variant">
          One signup per public address. Repeated connections and multiple tournament entries do not
          add another signup. Details reflect information supplied to GGG.
        </p>
        <div className="mb-4">
          <ReportExportButtons source="wallets" />
        </div>
        <div className="max-h-[55vh] overflow-auto rounded-xl border border-outline-variant">
          <table className="w-full min-w-[1800px] table-fixed text-left text-sm text-on-surface">
            <thead className="sticky top-0 bg-surface">
              <tr>
                {[
                  "Wallet address",
                  "Roles",
                  "Username / name",
                  "Email",
                  "Contact",
                  "Status",
                  "First seen (UTC)",
                  "Latest tx_hash",
                  "Details",
                ].map((title) => (
                  <th key={title} className="px-3 py-3" scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {wallets.items.map((wallet) => (
                <tr key={wallet.id}>
                  {[
                    wallet.walletAddress,
                    wallet.role,
                    wallet.username,
                    wallet.email,
                    wallet.contactNumber,
                    wallet.status,
                    wallet.timestamp,
                    wallet.txHash,
                    wallet.details,
                  ].map((value, index) => (
                    <td key={index} className="break-all px-3 py-3 align-top">
                      {value || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!wallets.items.length && (
            <p className="px-4 py-6 text-on-surface-variant">No wallet signups recorded yet.</p>
          )}
        </div>
      </section>

      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Link
          href="/admin/tournaments"
          className="glass-panel rounded-xl p-6 transition hover:border-primary/30"
        >
          <p className="label-caps text-on-surface-variant">Tournaments</p>
          <p className="data-mono mt-2 text-3xl text-acid-yellow">{o.tournamentCount}</p>
        </Link>
        {(["DRAFT", "ACTIVE", "FINISHED", "CANCELLED"] as const).map((s) => (
          <div key={s} className="glass-panel rounded-xl p-6">
            <p className="label-caps text-on-surface-variant">{s}</p>
            <p className="data-mono mt-2 text-3xl text-acid-yellow">{o.byStatus[s]}</p>
          </div>
        ))}
      </div>

      <section aria-label="Recent users" className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-on-surface">Recent users</h2>
          <Link
            href="/admin/users"
            className="label-caps text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            View all →
          </Link>
        </div>
        <table className="w-full">
          <thead>
            <tr className="label-caps text-left text-on-surface-variant">
              <th className="py-2 pr-4">Username</th>
              <th className="py-2 pr-4">Role</th>
              <th className="py-2">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {o.users.map((u) => (
              <tr key={u.id} className="text-on-surface">
                <td className="data-mono py-3 pr-4">{u.username}</td>
                <td className="py-3 pr-4">{u.role}</td>
                <td className="py-3 text-on-surface-variant">
                  {new Date(u.createdAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
