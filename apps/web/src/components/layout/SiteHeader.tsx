import Link from "next/link";
import { GggLogo } from "./GggLogo";

const NAV_LINKS = [
  { href: "/discover", label: "Discover" },
  { href: "/participations", label: "My tournaments" },
  { href: "/tournaments", label: "Organize" },
] as const;

const linkClass =
  "label-caps inline-flex min-h-11 items-center text-on-surface-variant transition hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow";

export function SiteHeader() {
  return (
    <header className="border-b border-outline-variant/70 bg-surface-container-lowest">
      <div className="mx-auto flex max-w-(--spacing-container-max) items-center justify-between gap-4 px-4 md:px-(--spacing-margin-desktop)">
        <Link
          href="/"
          aria-label="GGG home"
          className="inline-flex min-h-14 shrink-0 items-center gap-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
        >
          <GggLogo className="h-6 w-auto" />
          <span className="hidden text-lg font-extrabold -tracking-[0.02em] text-on-surface sm:inline">
            GGG
          </span>
        </Link>
        <nav
          aria-label="Main"
          className="flex flex-wrap items-center justify-end gap-x-4 sm:gap-x-6"
        >
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} prefetch={false} className={linkClass}>
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
