import Link from "next/link";
import { getCurrentUser } from "@/lib/auth-guards";
import { LogoutButton } from "@/components/ui/LogoutButton";
import { OrganizerEmailPrompt } from "@/components/account/OrganizerEmailPrompt";
import { getOrganizerEmailStatus } from "@/server/services/organizer-email";

export async function DashboardNav() {
  const user = await getCurrentUser();
  if (!user) return null;
  // The enrollment prompt is advisory; a status lookup failure must not break navigation.
  const needsEmail = await getOrganizerEmailStatus(user.id).then(
    (status) => !status.emailVerifiedAt,
    () => false,
  );

  return (
    <header className="border-b border-outline-variant bg-background">
      <div className="mx-auto flex max-w-(--spacing-container-max) items-center justify-between px-4 py-4 md:px-(--spacing-margin-desktop)">
        <nav aria-label="Dashboard" className="flex items-center gap-6">
          <Link
            href="/tournaments"
            className="label-caps text-on-surface transition hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Tournaments
          </Link>
          <Link
            href="/account"
            className="label-caps text-on-surface transition hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Account
          </Link>
        </nav>
        <LogoutButton />
      </div>
      {needsEmail && <OrganizerEmailPrompt />}
    </header>
  );
}
