"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Dialog } from "radix-ui";
import { LoaderCircle } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { isMobileBrowser } from "@/lib/freighter-link";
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
  const [handoff, setHandoff] = useState<{
    request: () => void;
    returned: boolean;
  } | null>(null);
  const request = prompt?.cancel;
  const launched = !!request && handoff?.request === request;
  const processing = launched && handoff.returned;
  const preparing = prompt?.kind === "sign" && !prompt.href;
  const onPhone = prompt !== null && isMobileBrowser();

  useEffect(() => {
    if (!request) return;
    let leftBrowser = document.visibilityState === "hidden";
    const leave = () => {
      leftBrowser = true;
      setHandoff({ request, returned: false });
    };
    const resume = () => {
      if (leftBrowser && document.visibilityState !== "hidden") {
        setHandoff({ request, returned: true });
      }
    };
    const visibilityChanged = () => {
      if (document.visibilityState === "hidden") leave();
      else resume();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    return () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
    };
  }, [request]);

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
            className="ph-no-capture relative max-h-[calc(100dvh_-_2rem)] w-full min-w-0 max-w-[24rem] overflow-y-auto overscroll-contain break-words rounded-xl border border-outline-variant bg-surface-container p-5 text-on-surface shadow-2xl sm:p-6"
          >
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">
              {prompt?.kind === "sign"
                ? "Transaction approval · wallet connected"
                : "Wallet connection"}
            </p>
            <Dialog.Title className="text-xl font-semibold">
              {processing
                ? prompt?.kind === "sign"
                  ? "Processing wallet approval"
                  : "Processing wallet connection"
                : prompt?.kind === "sign"
                  ? "Approve transaction in Freighter"
                  : "Connect Freighter"}
            </Dialog.Title>
            <Dialog.Description className="mt-3 text-sm text-on-surface-variant">
              {processing
                ? "Waiting for Freighter's response. Keep this tab open while we finish processing. If you haven't approved the request yet, return to Freighter to approve it."
                : preparing
                  ? "Your wallet is connected. Preparing your transaction request. Keep this browser open until the review button is ready."
                  : !onPhone && prompt?.kind === "sign"
                    ? "Unlock Freighter on your phone and approve the transaction. Keep this browser tab open."
                    : !onPhone
                      ? "Open Freighter on your phone and scan this QR code with its QR scanner. Approve Connect, then continue on this page to review the transaction."
                      : prompt?.kind === "sign"
                        ? "Tap Review transaction in Freighter, unlock the wallet, and approve the transaction. Then return to this browser to continue."
                        : "Tap Connect in Freighter, unlock the wallet, and approve Connect. Then return to this browser to continue. This step connects your wallet; transaction approval comes next."}
            </Dialog.Description>
            {prompt?.networkLabel && (
              <p className="mt-3 text-sm text-on-surface">Network: {prompt.networkLabel}</p>
            )}
            <p
              className="mt-4 flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-on-surface"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {(preparing || launched || !onPhone || prompt?.kind === "sign") && (
                <LoaderCircle
                  className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <span>
                {processing
                  ? prompt?.kind === "sign"
                    ? "Processing your wallet approval… Waiting for Freighter to confirm your response."
                    : "Processing your wallet connection… Waiting for Freighter to confirm your response."
                  : preparing
                    ? "Sending the request. Keep this browser open."
                    : !onPhone && prompt?.kind === "sign"
                      ? "The transaction request has been sent to your phone. Waiting for approval in Freighter."
                      : !onPhone
                        ? "Waiting for your phone to approve the wallet connection."
                        : prompt?.kind === "sign"
                          ? "The transaction request has been sent. Approve it in Freighter, then return here to finish. If Freighter did not open, tap Review transaction in Freighter."
                          : launched
                            ? "Connecting your wallet… Approve the connection in Freighter, then return here."
                            : "The connection request is ready. Tap Connect in Freighter to send it to the wallet."}
              </span>
            </p>
            {prompt?.kind === "connect" && prompt.pairingUri && (
              <div
                role="img"
                aria-label="Wallet connection QR code — scan with Freighter on your phone"
                className="mx-auto mt-4 w-fit max-w-full rounded-lg bg-white p-3"
              >
                <QRCodeSVG
                  value={prompt.pairingUri}
                  size={200}
                  level="M"
                  marginSize={4}
                  className="h-auto max-w-full"
                />
              </div>
            )}
            {prompt?.href && onPhone ? (
              <a
                href={prompt.href}
                onClick={() => setHandoff({ request: prompt.cancel, returned: false })}
                className="mt-5 block w-full rounded-lg bg-primary px-4 py-3 text-center font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                {prompt.kind === "sign"
                  ? "Review transaction in Freighter"
                  : "Connect in Freighter"}
              </a>
            ) : preparing ? (
              <button
                type="button"
                disabled
                className="mt-5 block w-full rounded-lg bg-primary px-4 py-3 text-center font-semibold text-on-primary opacity-50"
              >
                Preparing transaction…
              </button>
            ) : null}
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
                    {onPhone
                      ? "Could not copy the connection link. Try Connect in Freighter again."
                      : "Could not copy the connection link. Scan the QR code with Freighter on your phone."}
                  </p>
                )}
              </div>
            )}
            {prompt?.kind === "connect" && (
              <a
                href="https://freighter.app/"
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-block text-sm text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                Install Freighter
              </a>
            )}
            <Dialog.Close className="mt-5 block w-full rounded-lg border border-outline-variant px-4 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              Cancel
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
