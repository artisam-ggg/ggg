"use client";

import { useSyncExternalStore } from "react";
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
  return (
    <Dialog.Root
      open={prompt !== null}
      onOpenChange={(open) => {
        if (!open) prompt?.cancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <Dialog.Content className="relative max-h-[calc(100dvh_-_2rem)] w-full min-w-0 max-w-[24rem] overflow-y-auto overscroll-contain break-words rounded-xl border border-outline-variant bg-surface-container p-5 text-on-surface shadow-2xl sm:p-6">
            <Dialog.Title className="text-xl font-semibold">
              {prompt?.kind === "sign" ? "Approve in Freighter" : "Connect Freighter"}
            </Dialog.Title>
            <Dialog.Description className="mt-3 text-sm text-on-surface-variant">
              {prompt?.kind === "sign"
                ? "Review and approve the transaction in Freighter. Then return to this browser to continue."
                : "Approve the connection in the Freighter app. Then return to this browser to continue."}
            </Dialog.Description>
            <a
              href={prompt?.href}
              className="mt-5 block w-full rounded-lg bg-primary px-4 py-3 text-center font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Open Freighter
            </a>
            <p className="mt-3 text-sm text-on-surface-variant" role="status">
              Waiting for approval. If the app did not open, tap Open Freighter.
            </p>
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
