import type { ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { getCurrentUser } from "@/lib/auth-guards";

export async function AuthPageLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) return children;

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-background px-4">
      <div className="kinetic-glass w-full max-w-[384px] rounded-xl p-8 shadow-2xl">
        <CheckCircle2 className="mb-4 h-8 w-8 text-acid-yellow" aria-hidden="true" />
        <h1 className="text-2xl font-extrabold tracking-tight text-on-surface">
          You&apos;re already signed in
        </h1>
        <p className="mt-3 break-words text-sm text-on-surface-variant">
          Welcome back, {user.username}. You can continue to your dashboard.
        </p>
        <Link
          href={user.role === "ADMIN" ? "/admin" : "/tournaments"}
          className="label-caps mt-6 block rounded-lg bg-primary px-6 py-3 text-center font-bold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
        >
          Continue to dashboard
        </Link>
      </div>
    </main>
  );
}
