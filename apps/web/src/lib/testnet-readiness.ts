import { stellarNetworkLabel } from "@/lib/stellar-network";
import { formatAmount } from "@/lib/format-stroops";

/**
 * Read-only Testnet readiness matrix (Month 2, Deliverable 1, Day 2).
 *
 * Four signals — wallet, network, Testnet XLM balance and RPC — each resolve
 * to `ok`, `failure`, `checking` or `waiting` (blocked on an earlier signal).
 * This module is pure: it never touches a wallet, signs, funds or prepares a
 * transaction. Inputs come from read-only wallet getters and /api/readiness.
 */

export type ReadinessKey = "wallet" | "network" | "balance" | "rpc";
export type ReadinessState = "ok" | "failure" | "checking" | "waiting";

export type WalletSignal =
  | { status: "checking" }
  | { status: "disconnected" }
  | { status: "connected"; address: string; passphrase: string | null };

export type BalanceSignal =
  | { status: "checking" }
  | { status: "funded"; balanceStroops: string }
  | { status: "unfunded" }
  | { status: "error" };

export type RpcSignal = { status: "checking" } | { status: "ok" | "timeout" | "error" };

export type ReadinessInput = {
  expectedPassphrase: string;
  wallet: WalletSignal;
  balance: BalanceSignal | null;
  rpc: RpcSignal;
  /** Minimum native balance, in stroops, needed to proceed (fees + entry fee if XLM). */
  requiredStroops: bigint;
};

export type ReadinessItem = {
  key: ReadinessKey;
  label: string;
  state: ReadinessState;
  /** Short value shown next to the label, e.g. the address or balance. */
  value: string;
  /** Recovery guidance, present only when `state === "failure"`. */
  recovery?: string;
  /** Machine-readable failure reason, for tests and analytics. */
  reason?:
    | "disconnected"
    | "wrong-network"
    | "low-balance"
    | "unfunded"
    | "unavailable"
    | "timeout";
};

export type Readiness = { items: ReadinessItem[]; ready: boolean; summary: string };

export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
/** Base reserve (1 XLM) plus a margin for network fees. */
export const MIN_TESTNET_XLM_STROOPS = 20_000_000n;

export function requiredReadinessStroops(entryFee: string | bigint | null, asset?: string) {
  const fee = asset === undefined || asset === "XLM" ? BigInt(entryFee ?? 0) : 0n;
  return MIN_TESTNET_XLM_STROOPS + fee;
}

export function shortAddress(address: string) {
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-5)}` : address;
}

export function evaluateReadiness(input: ReadinessInput): Readiness {
  const networkLabel = stellarNetworkLabel(input.expectedPassphrase);
  const isTestnet = input.expectedPassphrase === TESTNET_PASSPHRASE;
  const items: ReadinessItem[] = [];
  const wallet = input.wallet;

  // 1. Wallet
  if (wallet.status === "checking") {
    items.push({ key: "wallet", label: "Wallet", state: "checking", value: "Checking…" });
  } else if (wallet.status === "disconnected") {
    items.push({
      key: "wallet",
      label: "Wallet",
      state: "failure",
      value: "Not connected",
      reason: "disconnected",
      recovery:
        "Install or unlock Varial and allow this site, or use “Connect wallet on phone” when you join. Then choose Re-check.",
    });
  } else {
    items.push({
      key: "wallet",
      label: "Wallet",
      state: "ok",
      value: shortAddress(wallet.address),
    });
  }

  // 2. Network (needs a connected wallet)
  if (wallet.status !== "connected") {
    items.push({
      key: "network",
      label: "Network",
      state: wallet.status === "checking" ? "checking" : "waiting",
      value: wallet.status === "checking" ? "Checking…" : "Connect a wallet first",
    });
  } else if (wallet.passphrase === input.expectedPassphrase) {
    items.push({ key: "network", label: "Network", state: "ok", value: networkLabel });
  } else {
    items.push({
      key: "network",
      label: "Network",
      state: "failure",
      value: wallet.passphrase ? stellarNetworkLabel(wallet.passphrase) : "Unknown network",
      reason: "wrong-network",
      recovery: `Open Varial settings, switch the network to ${networkLabel}, then choose Re-check.`,
    });
  }

  // 3. Balance (needs a connected wallet; reads only)
  const balance = input.balance;
  const balanceLabel = isTestnet ? "Testnet XLM" : "XLM balance";
  const needed = `${formatAmount(input.requiredStroops.toString())} XLM`;
  if (wallet.status !== "connected") {
    items.push({
      key: "balance",
      label: balanceLabel,
      state: wallet.status === "checking" ? "checking" : "waiting",
      value: wallet.status === "checking" ? "Checking…" : "Connect a wallet first",
    });
  } else if (!balance || balance.status === "checking") {
    items.push({ key: "balance", label: balanceLabel, state: "checking", value: "Checking…" });
  } else if (balance.status === "error") {
    items.push({
      key: "balance",
      label: balanceLabel,
      state: "failure",
      value: "Unavailable",
      reason: "unavailable",
      recovery: "The balance could not be read right now. Wait a moment, then choose Re-check.",
    });
  } else if (balance.status === "unfunded") {
    items.push({
      key: "balance",
      label: balanceLabel,
      state: "failure",
      value: "Account not funded",
      reason: "unfunded",
      recovery: isTestnet
        ? `This Testnet account has no XLM yet. Fund it yourself with Stellar Friendbot (free Testnet XLM, at least ${needed}), then choose Re-check. GGG never funds wallets.`
        : `This account is not funded. Add at least ${needed}, then choose Re-check.`,
    });
  } else {
    const have = BigInt(balance.balanceStroops);
    const value = `${formatAmount(balance.balanceStroops)} XLM`;
    if (have >= input.requiredStroops) {
      items.push({ key: "balance", label: balanceLabel, state: "ok", value });
    } else {
      items.push({
        key: "balance",
        label: balanceLabel,
        state: "failure",
        value,
        reason: "low-balance",
        recovery: isTestnet
          ? `You need at least ${needed} for fees${input.requiredStroops > MIN_TESTNET_XLM_STROOPS ? " and the entry fee" : ""}. Top up with Stellar Friendbot (free Testnet XLM), then choose Re-check.`
          : `You need at least ${needed}. Add XLM, then choose Re-check.`,
      });
    }
  }

  // 4. RPC (independent of the wallet)
  const rpc = input.rpc;
  if (rpc.status === "checking") {
    items.push({ key: "rpc", label: "Stellar RPC", state: "checking", value: "Checking…" });
  } else if (rpc.status === "ok") {
    items.push({ key: "rpc", label: "Stellar RPC", state: "ok", value: "Available" });
  } else {
    items.push({
      key: "rpc",
      label: "Stellar RPC",
      state: "failure",
      value: rpc.status === "timeout" ? "Timed out" : "Unavailable",
      reason: rpc.status === "timeout" ? "timeout" : "unavailable",
      recovery:
        rpc.status === "timeout"
          ? `${networkLabel} RPC did not answer in time. Check your connection, wait a moment, then choose Re-check. Nothing was sent.`
          : `${networkLabel} RPC is unavailable. Joining and creating are paused until it recovers; choose Re-check later. Nothing was sent.`,
    });
  }

  const ready = items.every((item) => item.state === "ok");
  const pending = items.some((item) => item.state === "checking");
  const attention = items.filter((item) => item.state === "failure").length;
  const summary = ready
    ? "Ready: wallet, network, balance and RPC checks passed."
    : pending
      ? "Checking Testnet readiness…"
      : `Not ready: ${attention} check${attention === 1 ? " needs" : "s need"} attention.`;
  return { items, ready, summary };
}
