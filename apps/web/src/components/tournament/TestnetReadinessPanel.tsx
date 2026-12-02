"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, CircleDashed, LoaderCircle, RefreshCw } from "lucide-react";
import { z } from "zod";
import { apiResponseSchema } from "@/lib/api";
import {
  evaluateReadiness,
  TESTNET_PASSPHRASE,
  type BalanceSignal,
  type ReadinessState,
  type RpcSignal,
  type WalletSignal,
} from "@/lib/testnet-readiness";
import { readWalletReadOnly } from "@/lib/wallet-readiness";

const readinessResponseSchema = apiResponseSchema(
  z.object({
    rpc: z.object({ status: z.enum(["ok", "timeout", "error"]) }),
    balance: z
      .union([
        z.object({ status: z.literal("funded"), balanceStroops: z.string().regex(/^\d+$/) }),
        z.object({ status: z.enum(["unfunded", "error"]) }),
      ])
      .nullable(),
  }),
);

export const READINESS_CLIENT_TIMEOUT_MS = 8_000;
export const FRIENDBOT_URL = "https://lab.stellar.org/account/fund";

type Props = {
  expectedPassphrase: string;
  /** Minimum native balance in stroops (decimal string). */
  requiredStroops: string;
  /** Address the page already holds from an approved connection. */
  knownAddress?: string | null;
  context: "join" | "create";
};

const STATE_TEXT: Record<ReadinessState, string> = {
  ok: "OK",
  failure: "Needs attention",
  checking: "Checking",
  waiting: "Waiting",
};

function StateIcon({ state }: { state: ReadinessState }) {
  const cls = "h-4 w-4 shrink-0";
  if (state === "ok") return <CheckCircle2 className={`${cls} text-primary`} aria-hidden="true" />;
  if (state === "failure")
    return <CircleAlert className={`${cls} text-error`} aria-hidden="true" />;
  if (state === "checking")
    return (
      <LoaderCircle
        className={`${cls} animate-spin motion-reduce:animate-none`}
        aria-hidden="true"
      />
    );
  return <CircleDashed className={`${cls} text-on-surface-variant`} aria-hidden="true" />;
}

/**
 * Read-only Testnet readiness panel shown in Join and Create guidance.
 * It reports wallet, network, Testnet XLM balance and RPC availability with
 * keyboard-operable recovery guidance. It never signs, funds or prepares.
 */
export function TestnetReadinessPanel({
  expectedPassphrase,
  requiredStroops,
  knownAddress,
  context,
}: Props) {
  const [wallet, setWallet] = useState<WalletSignal>({ status: "checking" });
  const [balance, setBalance] = useState<BalanceSignal | null>({ status: "checking" });
  const [rpc, setRpc] = useState<RpcSignal>({ status: "checking" });
  const run = useRef(0);

  const check = useCallback(async () => {
    const id = ++run.current;
    setWallet({ status: "checking" });
    setBalance({ status: "checking" });
    setRpc({ status: "checking" });
    const nextWallet = await readWalletReadOnly(expectedPassphrase, knownAddress);
    if (id !== run.current) return;
    setWallet(nextWallet);
    const address = nextWallet.status === "connected" ? nextWallet.address : null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READINESS_CLIENT_TIMEOUT_MS);
    try {
      const res = await fetch(
        `/api/readiness${address ? `?address=${encodeURIComponent(address)}` : ""}`,
        { signal: controller.signal, cache: "no-store" },
      );
      const parsed = readinessResponseSchema.safeParse(await res.json());
      if (id !== run.current) return;
      if (!res.ok || !parsed.success || !parsed.data.ok) throw new Error("readiness failed");
      setRpc(parsed.data.data.rpc);
      setBalance(address ? (parsed.data.data.balance ?? { status: "error" }) : null);
    } catch {
      if (id !== run.current) return;
      setRpc({ status: controller.signal.aborted ? "timeout" : "error" });
      setBalance(address ? { status: "error" } : null);
    } finally {
      clearTimeout(timer);
    }
  }, [expectedPassphrase, knownAddress]);

  useEffect(() => {
    // Initial state is already "checking"; start the read on the next tick.
    const initial = setTimeout(() => void check(), 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(initial);
      run.current += 1;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  const readiness = evaluateReadiness({
    expectedPassphrase,
    wallet,
    balance,
    rpc,
    requiredStroops: BigInt(requiredStroops),
  });
  const checking = readiness.items.some((item) => item.state === "checking");

  const isTestnet = expectedPassphrase === TESTNET_PASSPHRASE;
  const headingId = `readiness-${context}-heading`;

  return (
    <section
      aria-labelledby={headingId}
      data-testid="testnet-readiness"
      className="w-full rounded-xl border border-outline-variant/60 bg-surface-container-low p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold text-on-surface">
          {isTestnet ? "Testnet readiness" : "Network readiness"}
        </h3>
        <button
          type="button"
          onClick={() => void check()}
          disabled={checking}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-outline px-3 text-xs font-semibold text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {checking ? "Checking…" : "Re-check"}
        </button>
      </div>
      <p className="mt-1 text-xs text-on-surface-variant">
        Read-only check before you {context === "join" ? "join" : "create a tournament"}. It never
        asks your wallet to sign, fund or prepare a transaction.
      </p>
      <p aria-live="polite" aria-atomic="true" className="mt-2 text-sm font-medium text-on-surface">
        {readiness.summary}
      </p>
      <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {readiness.items.map((item) => (
          <li
            key={item.key}
            data-readiness={item.key}
            data-state={item.state}
            className={`min-w-0 rounded-lg border p-2.5 ${item.state === "failure" ? "border-error/60" : "border-outline-variant/50"}`}
          >
            <div className="flex items-center gap-2">
              <StateIcon state={item.state} />
              <span className="text-xs font-semibold text-on-surface">{item.label}</span>
              <span className="ml-auto text-[11px] text-on-surface-variant">
                {STATE_TEXT[item.state]}
              </span>
            </div>
            <p className="data-mono mt-1 break-all text-xs text-on-surface">{item.value}</p>
            {item.recovery && (
              <p className="mt-1 text-xs text-on-surface-variant">
                {item.recovery}
                {isTestnet && (item.reason === "unfunded" || item.reason === "low-balance") && (
                  <>
                    {" "}
                    <a
                      href={FRIENDBOT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      Open Stellar Lab (Friendbot)
                    </a>
                  </>
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
