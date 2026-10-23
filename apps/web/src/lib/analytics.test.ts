import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posthog = vi.hoisted(() => ({
  capture: vi.fn(),
  identify: vi.fn(),
  setPersonProperties: vi.fn(),
}));

vi.mock("posthog-js", () => ({ default: posthog }));

import {
  ANALYTICS_CONSENT_KEY,
  captureWalletConnected,
  captureWalletSignedUp,
  captureWalletTransactionSucceeded,
  type WalletTransactionType,
} from "./analytics";

const participant = {
  walletAddress: "GPLAYER",
  email: "player@example.com",
  username: "TestPlayer",
  contactNumber: "+1 555-0199",
};

describe("consent-gated wallet analytics", () => {
  it("captures a wallet signup only after optional analytics consent", () => {
    captureWalletSignedUp("GPLAYER", "PLAYER", { network: "Stellar Testnet" });
    expect(posthog.capture).not.toHaveBeenCalled();
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    captureWalletSignedUp("GPLAYER", "PLAYER", { network: "Stellar Testnet" });
    expect(posthog.capture).toHaveBeenCalledWith("wallet_signed_up", {
      wallet_address: "GPLAYER",
      role: "PLAYER",
      signup_method: "wallet",
      network: "Stellar Testnet",
    });
    expect(posthog.identify).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("captures the connection's flow role and tournament context", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    captureWalletConnected("GREFEREE", "REFEREE", {
      tournamentId: "t_1",
      network: "Stellar Testnet",
    });
    expect(posthog.capture).toHaveBeenCalledWith("wallet_connected", {
      wallet_address: "GREFEREE",
      role: "REFEREE",
      tournament_id: "t_1",
      network: "Stellar Testnet",
    });
  });

  it.each<[WalletTransactionType, string]>([
    ["deploy", "ORGANIZER"],
    ["join", "PLAYER"],
    ["claim_refund", "PLAYER"],
    ["finalize", "REFEREE"],
    ["cancel", "ORGANIZER"],
    ["fund_prize", "ORGANIZER"],
    ["claim_sponsorship_refund", "ORGANIZER"],
  ])("captures %s with the %s wallet role", (intent, role) => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    captureWalletTransactionSucceeded("GPLAYER", "TX", intent, undefined, {
      tournamentId: "t_1",
      network: "Stellar Testnet",
    });
    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: "GPLAYER",
      tx_hash: "TX",
      transaction_type: intent,
      role,
      tournament_id: "t_1",
      network: "Stellar Testnet",
    });
  });

  it("does not attach participant contact details to other transaction types", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    captureWalletTransactionSucceeded("GPLAYER", "TX", "claim_refund", participant);
    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: "GPLAYER",
      tx_hash: "TX",
      transaction_type: "claim_refund",
      role: "PLAYER",
    });
  });

  it("captures the public address after accepted consent", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");

    captureWalletConnected("GPLAYER");

    expect(posthog.capture).toHaveBeenCalledOnce();
    expect(posthog.capture).toHaveBeenCalledWith("wallet_connected", {
      wallet_address: "GPLAYER",
      role: "UNKNOWN",
    });
    const properties = posthog.capture.mock.calls[0]?.[1];
    expect(properties).not.toHaveProperty("$set");
    expect(properties).not.toHaveProperty("$set_once");
    expect(posthog.identify).not.toHaveBeenCalled();
    expect(posthog.setPersonProperties).not.toHaveBeenCalled();
  });

  it("captures a successful transaction with its wallet role", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");

    captureWalletTransactionSucceeded("GPLAYER", "TX_HASH", "join");

    expect(posthog.capture).toHaveBeenCalledOnce();
    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: "GPLAYER",
      tx_hash: "TX_HASH",
      transaction_type: "join",
      role: "PLAYER",
    });
    expect(posthog.identify).not.toHaveBeenCalled();
    expect(posthog.setPersonProperties).not.toHaveBeenCalled();
  });

  it("includes registration details only on the matching wallet's successful transaction", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");

    captureWalletTransactionSucceeded("GPLAYER", "TX_HASH", "join", participant);

    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: "GPLAYER",
      tx_hash: "TX_HASH",
      transaction_type: "join",
      role: "PLAYER",
      email: "player@example.com",
      username: "TestPlayer",
      contact_number: "+1 555-0199",
    });
    expect(posthog.identify).not.toHaveBeenCalled();
    expect(posthog.setPersonProperties).not.toHaveBeenCalled();
  });

  it("does not attach another wallet's registration details", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");

    captureWalletTransactionSucceeded("GOTHER", "TX_HASH", "join", participant);

    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: "GOTHER",
      tx_hash: "TX_HASH",
      transaction_type: "join",
      role: "PLAYER",
    });
  });

  it.each([null, "declined"])("does not capture with consent %s", (consent) => {
    if (consent) localStorage.setItem(ANALYTICS_CONSENT_KEY, consent);

    captureWalletConnected("GPLAYER");
    captureWalletTransactionSucceeded("GPLAYER", "TX_HASH", "join", participant);

    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("does not capture without a PostHog project token", () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "");
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");

    captureWalletConnected("GPLAYER");
    captureWalletTransactionSucceeded("GPLAYER", "TX_HASH", "join", participant);

    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("does not throw when PostHog capture fails", () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    posthog.capture.mockImplementationOnce(() => {
      throw new Error("blocked");
    });

    expect(() => captureWalletTransactionSucceeded("GPLAYER", "TX_HASH", "join")).not.toThrow();
  });
});
