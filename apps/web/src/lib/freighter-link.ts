"use client";

import { z } from "zod";

export function isMobileBrowser(): boolean {
  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

// Registered by the production Freighter app on both iOS and Android.
export function freighterDeepLink(uri: string): string {
  return `freighterwallet://wc?uri=${encodeURIComponent(uri)}`;
}

// WalletConnect session-request links identify the published request, rather
// than sending the user to the wallet's home screen or starting another pairing.
export function freighterRequestDeepLink(topic: string, requestId: number): string {
  const request = z
    .object({
      topic: z.string().min(1).max(256),
      requestId: z.number().int().positive().safe(),
    })
    .parse({ topic, requestId });
  return `freighterwallet://wc?requestId=${request.requestId}&sessionTopic=${encodeURIComponent(request.topic)}`;
}

export function openFreighter(href: string): void {
  // Keep the current tab and its form state alive while the wallet is open.
  window.location.assign(href);
}
