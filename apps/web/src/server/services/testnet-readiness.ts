import { env } from "@/lib/env";
import type { BalanceSignal } from "@/lib/testnet-readiness";

/**
 * Server-side, read-only probes for the Testnet readiness panel.
 * RPC: JSON-RPC `getHealth`. Balance: Horizon `GET /accounts/{id}`.
 * Neither call builds, signs, funds or submits anything.
 */

export const READINESS_TIMEOUT_MS = 4_000;

export type RpcProbe = { status: "ok" | "timeout" | "error" };

function isTimeout(error: unknown) {
  return (
    error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

export async function probeRpc(fetchImpl: typeof fetch = fetch): Promise<RpcProbe> {
  try {
    const res = await fetchImpl(env.SOROBAN_RPC_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
      signal: AbortSignal.timeout(READINESS_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return { status: "error" };
    const body = (await res.json()) as { result?: { status?: string } };
    return { status: body.result?.status === "healthy" ? "ok" : "error" };
  } catch (error) {
    return { status: isTimeout(error) ? "timeout" : "error" };
  }
}

/** Converts a Horizon decimal amount ("12.3456789") to stroops without floats. */
export function decimalToStroops(amount: string): string {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount);
  if (!match) throw new Error("Invalid amount");
  return (BigInt(match[1]!) * 10_000_000n + BigInt((match[2] ?? "").padEnd(7, "0"))).toString();
}

export async function probeBalance(
  address: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Exclude<BalanceSignal, { status: "checking" }>> {
  try {
    const res = await fetchImpl(
      `${env.HORIZON_URL.replace(/\/$/, "")}/accounts/${encodeURIComponent(address)}`,
      { signal: AbortSignal.timeout(READINESS_TIMEOUT_MS), cache: "no-store" },
    );
    if (res.status === 404) return { status: "unfunded" };
    if (!res.ok) return { status: "error" };
    const body = (await res.json()) as {
      balances?: { asset_type?: string; balance?: string }[];
    };
    const native = body.balances?.find((b) => b.asset_type === "native");
    if (!native?.balance) return { status: "error" };
    return { status: "funded", balanceStroops: decimalToStroops(native.balance) };
  } catch {
    return { status: "error" };
  }
}
