"use client";

import posthog from "posthog-js";

export const ANALYTICS_CONSENT_KEY = "ggg_cookie_consent";

// The wallet's role in this flow, independent of the signed-in account's permissions.
export type WalletRole = "PLAYER" | "ORGANIZER" | "REFEREE" | "UNKNOWN";

export type WalletAnalyticsContext = {
  tournamentId?: string;
  network?: string;
};

export type WalletTransactionType =
  | "deploy"
  | "join"
  | "claim_refund"
  | "finalize"
  | "cancel"
  | "fund_prize"
  | "claim_sponsorship_refund";

export type WalletTransactionParticipant = {
  walletAddress: string;
  email: string;
  username: string;
  contactNumber: string;
};

const transactionRoles: Record<WalletTransactionType, WalletRole> = {
  deploy: "ORGANIZER",
  join: "PLAYER",
  claim_refund: "PLAYER",
  finalize: "REFEREE",
  cancel: "ORGANIZER",
  fund_prize: "ORGANIZER",
  claim_sponsorship_refund: "ORGANIZER",
};

function contextProperties(context: WalletAnalyticsContext): Record<string, string> {
  return {
    ...(context.tournamentId ? { tournament_id: context.tournamentId } : {}),
    ...(context.network ? { network: context.network } : {}),
  };
}

function captureWithConsent(event: string, properties: Record<string, string>): void {
  if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN || typeof window === "undefined") return;

  try {
    if (localStorage.getItem(ANALYTICS_CONSENT_KEY) !== "accepted") return;
    posthog.capture(event, properties);
  } catch {
    // Optional analytics must never interrupt wallet or transaction access.
  }
}

export function captureWalletConnected(
  address: string,
  role: WalletRole = "UNKNOWN",
  context: WalletAnalyticsContext = {},
): void {
  captureWithConsent("wallet_connected", {
    wallet_address: address,
    role,
    ...contextProperties(context),
  });
}

export function captureWalletSignedUp(
  address: string,
  role: WalletRole,
  context: WalletAnalyticsContext = {},
): void {
  captureWithConsent("wallet_signed_up", {
    wallet_address: address,
    role,
    signup_method: "wallet",
    ...contextProperties(context),
  });
}

export function captureWalletTransactionSucceeded(
  address: string,
  txHash: string,
  transactionType: WalletTransactionType,
  participant?: WalletTransactionParticipant,
  context: WalletAnalyticsContext = {},
): void {
  // Registration details belong only to the wallet that supplied them for this transaction.
  const participantProperties =
    transactionType === "join" && participant?.walletAddress === address
      ? {
          email: participant.email,
          username: participant.username,
          contact_number: participant.contactNumber,
        }
      : {};

  captureWithConsent("wallet_transaction_succeeded", {
    wallet_address: address,
    tx_hash: txHash,
    transaction_type: transactionType,
    role: transactionRoles[transactionType],
    ...contextProperties(context),
    ...participantProperties,
  });
}
