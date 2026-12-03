import type { Metadata } from "next";
import { requireUser } from "@/lib/auth-guards";
import { getOrganizerEmailStatus } from "@/server/services/organizer-email";
import { OrganizerEmailSettings } from "@/components/account/OrganizerEmailSettings";

export const metadata: Metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requireUser("ORGANIZER");
  const status = await getOrganizerEmailStatus(user.id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 md:py-16">
      <h1 className="text-[32px] font-bold -tracking-[0.02em] text-on-surface">Account</h1>
      <p className="label-caps mt-1 text-xs text-on-surface-variant">{user.username}</p>
      <div className="mt-8">
        <OrganizerEmailSettings {...status} />
      </div>
    </main>
  );
}
