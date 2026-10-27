"use client";

import { useState, useSyncExternalStore } from "react";
import { Dialog } from "radix-ui";
import {
  getMobileWalletPrompt,
  getServerMobileWalletPrompt,
  subscribeMobileWalletPrompt,
} from "@/lib/wallet-mobile";

export function MobileWalletPrompt() {
  const prompt = useSyncExternalStore(
    subscribeMobileWalletPrompt,
    getMobileWalletPrompt,
    getServerMobileWalletPrompt,
  );
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const [copyFailedUri, setCopyFailedUri] = useState<string | null>(null);
  const preparing = prompt?.kind === "sign" && !prompt.href;
  async function copyConnection() {
    const uri = prompt?.pairingUri;
    if (!uri) return;
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(uri);
      setCopyFailedUri(null);
    } catch {
      setCopyFailedUri(uri);
    }
  }
  return (
    <Dialog.Root
      open={prompt !== null}
      onOpenChange={(open) => {
        if (!open) prompt?.cancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <Dialog.Content
            data-wallet-private
            className="relative max-h-[calc(100dvh_-_2rem)] w-full min-w-0 max-w-[24rem] overflow-y-auto overscroll-contain break-words rounded-xl border border-outline-variant bg-surface-container p-5 text-on-surface shadow-2xl sm:p-6"
          >
            <Dialog.Title className="text-xl font-semibold">
              {prompt?.kind === "sign" ? "Approve in Freighter" : "Connect Freighter"}
            </Dialog.Title>
            <Dialog.Description className="mt-3 text-sm text-on-surface-variant">
              {preparing
                ? "Preparing your transaction request. Keep this browser open until the review button is ready."
                : prompt?.kind === "sign"
                  ? "Tap Review transaction in Freighter, unlock the wallet, and approve the transaction. Then return to this browser to continue."
                  : "Tap Connect in Freighter, unlock the wallet, and approve Connect. If the transaction does not follow, return to this browser to continue."}
            </Dialog.Description>
            {prompt?.networkLabel && (
              <p className="mt-3 text-sm text-on-surface">Network: {prompt.networkLabel}</p>
            )}
            {prompt?.href ? (
              <a
                href={prompt.href}
                className="mt-5 block w-full rounded-lg bg-primary px-4 py-3 text-center font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                {prompt.kind === "sign"
                  ? "Review transaction in Freighter"
                  : "Connect in Freighter"}
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="mt-5 block w-full rounded-lg bg-primary px-4 py-3 text-center font-semibold text-on-primary opacity-50"
              >
                Preparing transaction…
              </button>
            )}
            <p className="mt-3 text-sm text-on-surface-variant" role="status">
              {preparing
                ? "Sending the request. Keep this browser open."
                : prompt?.kind === "sign"
                  ? "The transaction request has been sent. Approve it in Freighter, then return here to finish. If Freighter did not open, tap Review transaction in Freighter."
                  : "The connection request is ready. Tap Connect in Freighter to send it to the wallet."}
            </p>
            {prompt?.kind === "connect" && prompt.pairingUri && (
              <div className="mt-4 text-sm text-on-surface-variant">
                <button
                  type="button"
                  onClick={() => {
                    void copyConnection();
                  }}
                  className="text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {copiedUri === prompt.pairingUri
                    ? "Connection link copied"
                    : "Copy connection link"}
                </button>
                <p className="mt-2">
                  If Freighter only opens its Home screen, copy this connection link, open
                  Freighter&apos;s QR scanner, and paste it there. Approve Connect before signing.
                </p>
                {copyFailedUri === prompt.pairingUri && (
                  <p role="alert" className="mt-2 text-error">
                    Could not copy the connection link. Try Connect in Freighter again.
                  </p>
                )}
              </div>
            )}
            <a
              href="https://freighter.app/"
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-block text-sm text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Install Freighter
            </a>
            <Dialog.Close className="mt-5 block w-full rounded-lg border border-outline-variant px-4 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              Cancel
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
