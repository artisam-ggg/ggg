"use client";

import { z } from "zod";

export function isMobileBrowser(): boolean {
  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

const pairingUriSchema = z
  .string()
  .max(4096)
  .regex(/^wc:[^\s?#]+@2\?[^\s#]+$/);

// Freighter's WalletConnect Explorer listing registers the wc-redirect host.
// Reown appends /wc to that native redirect when passing a pairing URI. The
// wallet ignores links to other hosts even when the OS opens the app.
const FREIGHTER_WALLETCONNECT_ROUTE = "wc-redirect/wc";

function freighterAppLink(route: string): string {
  // Android Chrome and Brave support explicit package-targeted intent links.
  // Keep native links inside Freighter's Android WebView, which handles custom
  // schemes itself, and on iOS/iPadOS.
  const agent = navigator.userAgent;
  if (/Android/i.test(agent) && !/\bwv\b/i.test(agent)) {
    return `intent://${route}#Intent;scheme=freighterwallet;package=org.stellar.freighterwallet;end`;
  }
  return `freighterwallet://${route}`;
}

// The URI stays encoded inside one parameter until Freighter decodes it.
export function freighterDeepLink(uri: string): string {
  return freighterAppLink(
    `${FREIGHTER_WALLETCONNECT_ROUTE}?uri=${encodeURIComponent(pairingUriSchema.parse(uri))}`,
  );
}

// The native handoff retains WalletConnect request metadata. The transaction
// itself reaches the wallet over the approved relay session.
export function freighterRequestDeepLink(topic: string, requestId: number): string {
  const request = z
    .object({
      topic: z.string().min(1).max(256),
      requestId: z.number().int().positive().safe(),
    })
    .parse({ topic, requestId });
  return freighterAppLink(
    `${FREIGHTER_WALLETCONNECT_ROUTE}?requestId=${request.requestId}&sessionTopic=${encodeURIComponent(request.topic)}`,
  );
}

export function openFreighter(href: string): void {
  // Keep the current tab and its form state alive while the wallet is open.
  window.location.assign(href);
}
