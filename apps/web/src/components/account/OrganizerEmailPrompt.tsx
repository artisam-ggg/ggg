"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

const DISMISS_KEY = "ggg.organizer-email-prompt.dismissed";

function readDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false; // Storage unavailable: just show the prompt.
  }
}
const noSubscription = () => () => {};

/**
 * Month 2 #432: non-blocking prompt for organizers without a verified email.
 * Dismissal lasts for the browser session only, so the prompt comes back on
 * the next sign-in until the organizer enrolls.
 */
export function OrganizerEmailPrompt() {
  // Hidden on the server render so a dismissed prompt never flashes.
  const storedDismissal = useSyncExternalStore(noSubscription, readDismissed, () => true);
  const [dismissed, setDismissed] = useState(false);
  if (storedDismissal || dismissed) return null;

  return (
    <div
      role="region"
      aria-label="Add a verified email"
      className="border-b border-outline-variant bg-primary/10"
    >
      <div className="mx-auto flex max-w-(--spacing-container-max) flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between md:px-(--spacing-margin-desktop)">
        <p className="text-on-surface">
          Add and verify a Gmail address so you can recover your account if you forget your
          password.
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/account"
            className="rounded-lg bg-primary px-3 py-2 font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Add email
          </Link>
          <button
            type="button"
            onClick={() => {
              try {
                window.sessionStorage.setItem(DISMISS_KEY, "1");
              } catch {
                // Ignore: dismissal just won't persist.
              }
              setDismissed(true);
            }}
            className="rounded-lg px-3 py-2 text-on-surface-variant underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
