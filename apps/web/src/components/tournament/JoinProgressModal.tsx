"use client";

import { Dialog } from "radix-ui";
import { AlertTriangle, LoaderCircle, ShieldCheck } from "lucide-react";
import { JoinSteps } from "./JoinSteps";

export const ALREADY_JOINED_WARNING =
  "This wallet address has already joined this tournament. Each wallet can join this tournament only once.";

export type JoinPhase =
  | "idle"
  | "connecting"
  | "checking"
  | "ready"
  | "preparing"
  | "signing"
  | "submitting"
  | "awaitingConfirmation"
  | "success"
  | "alreadyJoined"
  | "ineligible"
  | "error";

const copy = {
  idle: ["Join tournament", "Complete each step to register your entry."],
  connecting: [
    "Connect your wallet",
    "Approve the wallet connection in Varial, then return here. Your tournament entry comes next.",
  ],
  checking: [
    "Wallet connected",
    "Checking whether this wallet already has a tournament entry. Keep this tab open.",
  ],
  ready: [
    "Email verified for this wallet",
    "Your Gmail is verified for this tournament and wallet. Continue to review and approve your tournament entry in a separate transaction.",
  ],
  preparing: [
    "Preparing tournament entry",
    "Preparing your registration for Varial. Your wallet is already connected.",
  ],
  signing: [
    "Approve tournament entry",
    "Approve the registration transaction in Varial, then return here. Connecting your wallet alone does not register your entry.",
  ],
  submitting: [
    "Confirming your entry",
    "Your wallet approval is complete. Sending your signed entry and waiting for network confirmation. Do not submit another entry.",
  ],
  awaitingConfirmation: [
    "Entry submitted",
    "Your entry is awaiting network confirmation. You can hide this window and check progress here later.",
  ],
  success: ["You're in!", "Your tournament entry is confirmed."],
  alreadyJoined: ["Wallet already joined", "Your existing tournament registration is still valid."],
  ineligible: [
    "Registration closed",
    "This tournament changed after you opened it. Nothing was signed and no entry fee was sent.",
  ],
  error: ["Entry not completed", "Review the message below before trying again."],
} as const;

export function JoinProgressModal({
  open,
  phase,
  entryLabel,
  networkLabel,
  error,
  errorStep,
  transactionUrl,
  onContinue,
  onRetry,
  onHide,
}: {
  open: boolean;
  phase: JoinPhase;
  entryLabel: string;
  networkLabel: string;
  error: string | null;
  errorStep: 2 | 4 | 5;
  transactionUrl: string | null;
  onContinue: () => void;
  onRetry: () => void;
  onHide: () => void;
}) {
  const [title, description] = copy[phase];
  const current =
    phase === "error" || phase === "ineligible"
      ? errorStep
      : ["connecting", "checking"].includes(phase)
        ? 2
        : ["submitting", "awaitingConfirmation", "success", "alreadyJoined"].includes(phase)
          ? 5
          : 4;
  const busy = ["connecting", "checking", "preparing", "signing", "submitting"].includes(phase);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onHide();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-outline-variant bg-surface p-5 text-on-surface shadow-2xl">
          <p className="label-caps text-xs text-primary">Tournament registration</p>
          <JoinSteps
            current={current}
            complete={phase === "success" || phase === "alreadyJoined"}
          />
          <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-3 text-sm leading-relaxed text-on-surface-variant">
            {description}
          </Dialog.Description>
          {phase === "alreadyJoined" && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm text-primary"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {ALREADY_JOINED_WARNING}
            </p>
          )}
          {phase === "ready" && (
            <div className="mt-4 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
              <p className="flex items-center gap-2 font-medium text-primary">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Wallet connection complete
              </p>
              <p className="mt-2">Entry fee: {entryLabel}</p>
              <p className="mt-1 text-on-surface-variant">
                Network: {networkLabel}. Stellar network fees also apply.
              </p>
            </div>
          )}
          {busy && (
            <p role="status" className="mt-4 flex items-center gap-2 text-sm text-primary">
              <LoaderCircle
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {phase === "signing" ? "Waiting for transaction approval" : "In progress…"}
            </p>
          )}
          {(phase === "error" || phase === "ineligible") && (
            <p role="alert" className="mt-4 text-sm text-error">
              {error}
            </p>
          )}
          {phase === "ready" && (
            <button
              type="button"
              onClick={onContinue}
              className="mt-5 min-h-12 w-full rounded-lg bg-primary px-4 py-3 font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Continue to tournament entry
            </button>
          )}
          {phase === "error" && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-5 min-h-12 w-full rounded-lg bg-primary px-4 py-3 font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Review details and retry
            </button>
          )}
          {transactionUrl &&
            (phase === "awaitingConfirmation" ||
              phase === "error" ||
              phase === "alreadyJoined") && (
              <a
                href={transactionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 block text-sm text-primary underline"
              >
                {phase === "alreadyJoined"
                  ? "View transaction receipt"
                  : phase === "error"
                    ? "View failed transaction"
                    : "View submitted transaction"}
              </a>
            )}
          <Dialog.Close className="mt-4 min-h-11 w-full rounded-lg border border-outline-variant px-4 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
            {phase === "alreadyJoined"
              ? "View registration"
              : phase === "error" || phase === "success" || phase === "ineligible"
                ? "Close"
                : "Hide progress"}
          </Dialog.Close>
          {phase !== "error" &&
            phase !== "success" &&
            phase !== "alreadyJoined" &&
            phase !== "ineligible" && (
              <p className="mt-2 text-center text-xs text-on-surface-variant">
                Reopen this step from the tournament page at any time.
              </p>
            )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
