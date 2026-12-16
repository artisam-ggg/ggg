import Link from "next/link";
import { GggLogo } from "./GggLogo";

const linkClass =
  "inline-flex min-h-11 items-center text-on-surface-variant transition hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

export function SiteFooter() {
  return (
    <footer className="border-t border-outline-variant/70 bg-surface-container-lowest">
      <div className="mx-auto flex max-w-(--spacing-container-max) flex-col gap-4 px-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between md:px-(--spacing-margin-desktop)">
        <div className="flex items-center gap-3">
          <GggLogo className="h-4 w-auto" />
          <p className="text-on-surface-variant">
            <span className="font-semibold text-on-surface">Good Game Guild</span> runs on Stellar
            Testnet; amounts are Testnet tokens.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6">
          <nav aria-label="Footer" className="flex gap-x-6">
            <Link href="/discover" prefetch={false} className={linkClass}>
              Discover
            </Link>
            <Link href="/privacy" prefetch={false} className={linkClass}>
              Privacy
            </Link>
          </nav>
          <p className="text-on-surface-variant">&copy; {new Date().getFullYear()} GGG</p>
        </div>
      </div>
    </footer>
  );
}
