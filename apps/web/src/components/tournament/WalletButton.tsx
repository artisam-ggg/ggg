"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Wallet } from "lucide-react";
import { ensureWallet, type WalletTransport } from "@/lib/wallet";
import { disconnectMobileWallet, subscribeMobileWalletInvalidation } from "@/lib/wallet-mobile";
import { captureWalletConnected, type WalletRole } from "@/lib/analytics";
import { trackWalletSignup } from "@/lib/wallet-signup";
import { stellarNetworkLabel } from "@/lib/stellar-network";
import { cn } from "@/lib/utils";

interface WalletButtonProps {
  initialAddress?: string;
  expectedPassphrase: string;
  onConnected: (address: string | null) => void;
  buttonClassName?: string;
  analyticsRole?: WalletRole;
  tournamentId?: string;
  transport?: WalletTransport;
  disabled?: boolean;
}

export function WalletButton({
  initialAddress,
  expectedPassphrase,
  onConnected,
  buttonClassName,
  analyticsRole = "UNKNOWN",
  tournamentId,
  transport,
  disabled = false,
}: WalletButtonProps) {
  const [address, setAddress] = useState<string | null>(initialAddress ?? null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [needsRecheck, setNeedsRecheck] = useState(false);
  const attemptId = useRef(0);
  const networkLabel = stellarNetworkLabel(expectedPassphrase);

  useEffect(
    () =>
      subscribeMobileWalletInvalidation(() => {
        attemptId.current += 1;
        setConnecting(false);
        setAddress(null);
        setNeedsRecheck(false);
        setError(null);
        setNotice(null);
        onConnected(null);
      }),
    [onConnected],
  );

  if (address) {
    return (
      <div className="flex max-w-full flex-col items-start gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="data-mono inline-flex items-center gap-2 rounded-full border-2 border-acid-yellow px-3 py-1 text-acid-yellow"
            aria-label={`Wallet ${address}`}
          >
            <Wallet className="h-4 w-4 shrink-0 text-acid-yellow" aria-hidden="true" />
            {address.slice(0, 6)}…{address.slice(-5)}
          </span>
          <button
            type="button"
            disabled={connecting || disabled}
            onClick={handleConnect}
            className="label-caps text-sm text-acid-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-electric-violet-strong disabled:opacity-50"
          >
            {connecting ? "Re-checking…" : "Re-check Wallet"}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              attemptId.current += 1;
              setConnecting(false);
              setAddress(null);
              setNeedsRecheck(false);
              setError(null);
              setNotice(null);
              onConnected(null);
              void disconnectMobileWallet();
            }}
            className="label-caps text-sm text-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-electric-violet-strong"
          >
            Disconnect Wallet
          </button>
        </div>
        {needsRecheck && (
          <p className="text-sm text-on-surface-variant">
            Wallet is not verified for {networkLabel}. Switch networks, then choose Re-check Wallet.
          </p>
        )}
        {connecting && (
          <p role="status" className="flex items-center gap-2 text-sm text-on-surface-variant">
            <LoaderCircle
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            Checking your wallet connection… Keep this tab open.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-on-surface-variant">
            {notice}
          </p>
        )}
      </div>
    );
  }

  async function handleConnect() {
    if (disabled || connecting) return;
    const currentAttempt = ++attemptId.current;
    setError(null);
    setNotice(null);
    setConnecting(true);
    try {
      const a = await (transport
        ? ensureWallet(expectedPassphrase, transport)
        : ensureWallet(expectedPassphrase));
      if (currentAttempt !== attemptId.current) return;
      void trackWalletSignup(a, analyticsRole, {
        network: networkLabel,
        ...(tournamentId ? { tournamentId } : {}),
      });
      if (a === address) {
        setNotice("Wallet re-checked");
        if (needsRecheck) {
          setNeedsRecheck(false);
          onConnected(a);
        }
      } else {
        setAddress(a);
        setNotice("Wallet connected successfully.");
        setNeedsRecheck(false);
        captureWalletConnected(a, analyticsRole, {
          network: networkLabel,
          ...(tournamentId ? { tournamentId } : {}),
        });
        onConnected(a);
      }
    } catch (e: unknown) {
      if (currentAttempt !== attemptId.current) return;
      if (address !== null) {
        setNeedsRecheck(true);
        onConnected(null);
      }
      setError(e instanceof Error ? e.message : "Failed to connect wallet");
    } finally {
      if (currentAttempt === attemptId.current) setConnecting(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        disabled={connecting || disabled}
        onClick={handleConnect}
        className={cn(
          "label-caps rounded-lg bg-acid-yellow px-4 py-2 text-on-secondary-fixed transition-transform active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-electric-violet-strong disabled:opacity-50",
          buttonClassName,
        )}
      >
        {connecting ? (
          <span className="inline-flex items-center gap-2">
            <span
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-on-secondary-fixed border-t-transparent motion-reduce:animate-none"
              aria-hidden="true"
            />
            Connecting…
          </span>
        ) : (
          "Connect Wallet"
        )}
      </button>
      {connecting && (
        <p role="status" className="mt-2 text-sm text-on-surface-variant">
          Connecting your wallet… Approve in Freighter, then keep this tab open while we finish.
        </p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
        Connect on {networkLabel}. Your public address creates a wallet profile. Transactions
        require your approval.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
