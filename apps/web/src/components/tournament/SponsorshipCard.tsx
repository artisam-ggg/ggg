"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { TransactionBuilder } from "@stellar/stellar-sdk";
import { z } from "zod";
import { apiResponseSchema } from "@/lib/api";
import { tokenUnits } from "@/lib/token-amount";
import { formatStroops } from "@/lib/format-stroops";
import { signAndSubmit, SubmissionError } from "@/lib/wallet";
import { WalletButton } from "./WalletButton";
import { Button } from "@/components/ui/button";

const preparedSchema = apiResponseSchema(
  z.object({ unsignedXdr: z.string().min(1), network: z.string() }),
);
const statusSchema = apiResponseSchema(
  z.object({ hash: z.string(), status: z.enum(["SUCCESS", "FAILED", "PENDING"]) }),
);
type Phase = "idle" | "signing" | "pending" | "success" | "error";

export function SponsorshipCard(props: {
  tournamentId: string;
  organizerAddr: string;
  passphrase: string;
  asset: "XLM" | "USDC";
  funded: string;
  returned: string;
  canFund: boolean;
  canReturn: boolean;
}) {
  const router = useRouter();
  const [wallet, setWallet] = useState("");
  const [amount, setAmount] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const endpoint = `/api/tournaments/${props.tournamentId}/sponsorship`;
  const busy = phase === "signing" || phase === "pending";
  const matchingWallet = wallet === props.organizerAddr;

  async function submit(action: "FUND" | "REFUND") {
    if (busy || !matchingWallet) return;
    setPhase("signing");
    setMessage("");
    setHash(null);
    let preparedHash: string | undefined;
    try {
      const units = action === "FUND" ? tokenUnits(amount) : 0n;
      if (action === "FUND" && units <= 0n)
        throw new Error("Prize funding must be greater than zero");
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "FUND" ? { action, amount: units.toString() } : { action }),
      });
      const parsed = preparedSchema.parse(await response.json());
      if (!parsed.ok) throw new Error(parsed.error.message);
      if (!response.ok) throw new Error("Could not prepare sponsorship");
      const tx = TransactionBuilder.fromXDR(parsed.data.unsignedXdr, props.passphrase);
      preparedHash = Array.from(tx.hash())
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      const result = await signAndSubmit(
        parsed.data.unsignedXdr,
        action === "FUND" ? "fund_prize" : "claim_sponsorship_refund",
        `/api/tournaments/${props.tournamentId}/submit`,
        props.passphrase,
      );
      setHash(result.txHash);
      setPhase("success");
      setMessage(
        action === "FUND"
          ? "Organizer funding confirmed."
          : "Sponsored principal return confirmed.",
      );
      router.refresh();
    } catch (error) {
      const uncertain =
        error instanceof SubmissionError &&
        ["TX_TIMEOUT", "CONFIRMATION_FAILED", "SUBMIT_FAILED"].includes(error.details.code);
      const unknownBroadcast =
        preparedHash &&
        !(error instanceof SubmissionError) &&
        error instanceof Error &&
        !error.message.includes("Nothing was submitted");
      if (uncertain || unknownBroadcast) {
        setHash(
          error instanceof SubmissionError
            ? (error.details.txHash ?? preparedHash ?? null)
            : (preparedHash ?? null),
        );
        setPhase("pending");
        setMessage(
          "Confirmation is pending. Check this transaction before creating another funding request.",
        );
      } else {
        setPhase("error");
        setMessage(error instanceof Error ? error.message : "Sponsorship failed");
      }
    }
  }

  async function check() {
    if (!hash) return;
    try {
      const response = await fetch(`${endpoint}?hash=${encodeURIComponent(hash)}`);
      const parsed = statusSchema.parse(await response.json());
      if (!parsed.ok) throw new Error(parsed.error.message);
      if (parsed.data.status === "PENDING") {
        setMessage("Still awaiting confirmation. No additional transaction was submitted.");
        return;
      }
      setPhase(parsed.data.status === "SUCCESS" ? "success" : "error");
      setMessage(
        parsed.data.status === "SUCCESS"
          ? "Transaction confirmed."
          : "Transaction failed on-chain; funds were not moved. You may retry.",
      );
      router.refresh();
    } catch {
      setMessage("Could not check confirmation. Keep the transaction hash and try checking again.");
    }
  }

  return (
    <section aria-label="Organizer prize funding" className="kinetic-glass rounded-2xl p-6">
      <h2 className="text-lg font-semibold">Organizer prize funding</h2>
      <p className="mt-2">
        Confirmed funding: {formatStroops(props.funded)} {props.asset}. Returned:{" "}
        {formatStroops(props.returned)} {props.asset}.
      </p>
      <p className="mt-2 text-sm text-on-surface-variant">
        Only your organizer wallet can fund or reclaim sponsored principal. Prizes are locked during
        play. Before settlement, cancellation or deadline expiry allows one return of your
        sponsorship. Players cannot claim it.
      </p>
      {(props.canFund || props.canReturn) && (
        <div className="mt-4">
          <WalletButton
            expectedPassphrase={props.passphrase}
            analyticsRole="ORGANIZER"
            tournamentId={props.tournamentId}
            onConnected={(address) => setWallet(address ?? "")}
          />
          {wallet && !matchingWallet && (
            <p role="alert">Connect the configured organizer wallet.</p>
          )}
          {props.canFund && (
            <div className="mt-4">
              <label htmlFor="fundingAmount">Add prize ({props.asset})</label>
              <input
                id="fundingAmount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={busy}
                className="ml-2 rounded border p-2"
              />
              <Button
                className="mt-2"
                disabled={!matchingWallet || busy}
                onClick={() => void submit("FUND")}
              >
                Fund prize
              </Button>
            </div>
          )}
          {props.canReturn && (
            <Button
              className="mt-4"
              disabled={!matchingWallet || busy}
              onClick={() => void submit("REFUND")}
            >
              Reclaim sponsored principal
            </Button>
          )}
        </div>
      )}
      {phase === "signing" && <p role="status">Preparing and awaiting your wallet signature…</p>}
      {message && (
        <p role={phase === "error" ? "alert" : "status"} className="mt-4">
          {message}
        </p>
      )}
      {hash && <p className="mt-2 break-all text-xs">Transaction: {hash}</p>}
      {phase === "pending" && hash && (
        <Button className="mt-2" onClick={() => void check()}>
          Check confirmation
        </Button>
      )}
      <p className="mt-2 text-xs text-on-surface-variant">
        Stellar wallet and network transaction fees still apply.
      </p>
    </section>
  );
}
