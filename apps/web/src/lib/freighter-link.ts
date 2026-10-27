"use client";

export function isMobileBrowser(): boolean {
  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

// Registered by the production Freighter app on both iOS and Android.
export function freighterDeepLink(uri?: string): string {
  return uri ? `freighterwallet://wc?uri=${encodeURIComponent(uri)}` : "freighterwallet://";
}

export function openFreighter(href: string): void {
  // Keep the current tab and its form state alive while the wallet is open.
  window.location.assign(href);
}
