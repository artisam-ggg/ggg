"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { CandidateCard } from "./CandidateCard";
import { PodiumSlot } from "./PodiumSlot";
import { SettlementModal } from "./SettlementModal";
import { RandomWinnerReveal } from "./RandomWinnerReveal";
import { WalletButton } from "@/components/tournament/WalletButton";
import { WalletActionNotice } from "@/components/tournament/WalletActionNotice";
import { PrizeBreakdown } from "@/components/tournament/PrizeBreakdown";
import { fetchTournamentStatus } from "@/lib/tournament-status";
import { signAndSubmit, SubmissionError } from "@/lib/wallet";
import { BackButton } from "@/components/ui/BackButton";
import { selectRandomWinners } from "@/lib/random-winners";
import { formatStroops } from "@/lib/format-stroops";
import { apiResponseSchema } from "@/lib/api";
import { z } from "zod";

type Phase = "idle" | "review" | "submitting" | "signing" | "awaitingConfirmation" | "error";

const REFRESH_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];

type Participant = { playerAddr: string; name?: string | null; joinedAt: string };

interface SettlementConsoleProps {
  tournamentId: string;
  refereeAddr: string;
  participants: Participant[];
  passphrase: string;
  distributionBps?: number[];
  pool?: string;
  asset?: "XLM" | "USDC";
  settlementDeadline?: number | null;
}

export function SettlementConsole({
  tournamentId,
  refereeAddr,
  participants,
  passphrase,
  distributionBps = [6000, 3000, 1000],
  pool = "0",
  asset = "XLM",
  settlementDeadline,
}: SettlementConsoleProps) {
  const router = useRouter();
  const [wallet, setWallet] = useState<string | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>(() => distributionBps.map(() => null));
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [confirmationAttempts, setConfirmationAttempts] = useState(0);
  const [selectionKind, setSelectionKind] = useState<"manual" | "random">("manual");
  const [replaceSelection, setReplaceSelection] = useState(false);
  const [reviewedWinners, setReviewedWinners] = useState<string[] | null>(null);
  const [revealingWinners, setRevealingWinners] = useState<string[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const editing = (phase === "idle" || phase === "error") && revealingWinners === null;
  const eligible = [...new Set(participants.map((p) => p.playerAddr))];
  const expired = settlementDeadline != null && settlementDeadline * 1000 <= now;

  const assignedSet = new Set(slots.filter((s): s is string => s !== null));

  function assign(rank: number, addr: string) {
    if (!editing || !eligible.includes(addr)) return;
    setSelectionKind("manual");
    setSlots((prev) => {
      const next = prev.map((s) => (s === addr ? null : s));
      next[rank - 1] = addr;
      return next;
    });
  }

  function clear(rank: number) {
    if (!editing) return;
    setSelectionKind("manual");
    setSlots((prev) => {
      const next = [...prev];
      next[rank - 1] = null;
      return next;
    });
  }

  const isReferee = wallet !== null && wallet === refereeAddr;
  const allFilled = slots.every((s) => s !== null);
  const allDistinct = new Set(slots).size === slots.length;
  const awaitingConfirmation = phase === "awaitingConfirmation";
  const ready =
    isReferee &&
    allFilled &&
    allDistinct &&
    !expired &&
    slots.every((s) => s !== null && eligible.includes(s)) &&
    editing;
  const canDraw = isReferee && editing && !expired && eligible.length >= distributionBps.length;
  function draw() {
    if (!canDraw) return;
    try {
      const winners = selectRandomWinners(eligible, distributionBps.length);
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        setSlots(winners);
        setSelectionKind("random");
      } else {
        setRevealingWinners(winners);
      }
      setReplaceSelection(false);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Random selection unavailable");
    }
  }
  const completeReveal = useCallback(() => {
    if (!revealingWinners) return;
    setSlots(revealingWinners);
    setSelectionKind("random");
    setRevealingWinners(null);
  }, [revealingWinners]);
  function review() {
    if (!ready) return;
    setReviewedWinners(slots.filter((s): s is string => s !== null));
    setPhase("review");
  }

  useEffect(() => {
    if (!awaitingConfirmation || confirmationAttempts >= REFRESH_DELAYS_MS.length) return;

    let cancelled = false;
    const timeout = window.setTimeout(() => {
      void fetchTournamentStatus(tournamentId).then((status) => {
        if (cancelled) return;
        if (status === "FINISHED") {
          router.push(`/tournaments/${tournamentId}`);
          return;
        }
        setConfirmationAttempts((attempts) => attempts + 1);
      });
    }, REFRESH_DELAYS_MS[confirmationAttempts]);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [awaitingConfirmation, confirmationAttempts, router, tournamentId]);

  async function finalize() {
    if (phase !== "review" || !reviewedWinners || !isReferee || expired) return;
    setError(null);
    setConfirmationAttempts(0);
    try {
      setPhase("submitting");
      const res = await fetch(`/api/tournaments/${tournamentId}/finalize`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-wallet-address": wallet!,
        },
        body: JSON.stringify({ winners: reviewedWinners }),
      });
      const parsed = apiResponseSchema(
        z.object({ unsignedXdr: z.string().min(1), network: z.string() }),
      ).safeParse(await res.json());
      if (!parsed.success) throw new Error("Finalize request failed");
      if (!parsed.data.ok) throw new Error(parsed.data.error.message);
      const built = parsed.data;

      setPhase("signing");
      await signAndSubmit(
        built.data.unsignedXdr,
        "finalize",
        `/api/tournaments/${tournamentId}/submit`,
        passphrase,
      );

      router.push(`/tournaments/${tournamentId}`);
    } catch (e: unknown) {
      if (e instanceof SubmissionError && e.details.retryable && e.details.txHash) {
        setPhase("awaitingConfirmation");
        return;
      }
      setPhase("error");
      setError(e instanceof Error ? e.message : "Finalization failed");
    }
  }

  async function refreshSettlementStatus() {
    if ((await fetchTournamentStatus(tournamentId)) === "FINISHED") {
      router.push(`/tournaments/${tournamentId}`);
      return;
    }
    setConfirmationAttempts((attempts) => Math.min(attempts + 1, REFRESH_DELAYS_MS.length));
  }

  const modalOpen = phase === "submitting" || phase === "signing";

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {!revealingWinners &&
          slots
            .map((addr, index) =>
              addr ? `Rank ${index + 1}: ${addr.slice(0, 6)}…${addr.slice(-6)}` : null,
            )
            .filter(Boolean)
            .join(" | ")}
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Main panel */}
        <section
          className="brutalist-border rounded-none p-8 lg:col-span-8"
          aria-label="Settlement console"
        >
          <div className="mb-6">
            <BackButton href={`/tournaments/${tournamentId}`} />
          </div>

          <h1 className="text-[32px] font-bold italic -tracking-[0.02em] text-on-surface">
            Referee Settlement Console
          </h1>
          <p className="mt-2 text-xs text-on-surface-variant">
            Assign {slots.length} ranked winners by drag-and-drop or keyboard.
          </p>

          <div className="mt-6">
            <PrizeBreakdown
              distributionBps={distributionBps}
              pool={pool}
              asset={asset}
              heading="Payout preview"
            />
          </div>

          <div className="mt-6">
            <button
              type="button"
              disabled={!canDraw}
              onClick={() => (slots.some(Boolean) ? setReplaceSelection(true) : draw())}
              className="label-caps rounded-lg border border-primary px-4 py-3 text-on-surface disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              aria-describedby="random-selection-help"
            >
              {revealingWinners ? "Revealing winners…" : "Randomly select winners"}
            </button>
            <p id="random-selection-help" className="mt-2 text-xs text-on-surface-variant">
              {expired
                ? "Settlement deadline has passed."
                : eligible.length < distributionBps.length
                  ? `Need at least ${distributionBps.length} distinct confirmed participants.`
                  : !isReferee
                    ? "Connect the configured referee wallet to draw winners."
                    : "Referee-assisted draw using secure browser randomness. Redraws and manual edits are allowed; this is not an independently verifiable raffle."}
            </p>
            {replaceSelection && (
              <div className="mt-3" role="group" aria-label="Replace winner selection">
                <p className="text-sm text-on-surface">
                  Replace the current selection with a new random draw?
                </p>
                <button
                  type="button"
                  disabled={!canDraw}
                  onClick={draw}
                  className="mr-4 mt-2 underline"
                >
                  Replace current selection
                </button>
                <button
                  type="button"
                  onClick={() => setReplaceSelection(false)}
                  className="underline"
                >
                  Keep current selection
                </button>
              </div>
            )}
            {revealingWinners ? (
              <p role="status" className="mt-2 text-sm text-primary">
                Revealing all {revealingWinners.length} winners together…
              </p>
            ) : selectionKind === "random" ? (
              <p role="status" className="mt-2 text-sm text-on-surface">
                Randomly selected winners — review before signing.
              </p>
            ) : null}
          </div>

          {/* Podium slots */}
          <div
            className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
            aria-label="Payout ranks"
            aria-busy={revealingWinners !== null}
          >
            {revealingWinners ? (
              <RandomWinnerReveal
                winners={revealingWinners.map((addr) => ({
                  addr,
                  name: participants.find((p) => p.playerAddr === addr)?.name ?? null,
                }))}
                onComplete={completeReveal}
              />
            ) : (
              slots.map((_, index) => {
                const r = index + 1;
                const slotAddr = slots[r - 1] ?? null;
                const slotParticipant = slotAddr
                  ? participants.find((p) => p.playerAddr === slotAddr)
                  : null;
                return (
                  <PodiumSlot
                    key={r}
                    rank={r}
                    addr={slotAddr}
                    name={slotParticipant?.name ?? null}
                    onAssign={(addr) => assign(r, addr)}
                    onClear={() => clear(r)}
                  />
                );
              })
            )}
          </div>

          {/* Wallet connect + finalize */}
          <div className="mt-8">
            <WalletActionNotice expectedPassphrase={passphrase}>
              Finalizing distributes the escrow pool to the ranked wallets above and cannot be
              undone.
            </WalletActionNotice>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <WalletButton
              expectedPassphrase={passphrase}
              onConnected={setWallet}
              analyticsRole="REFEREE"
              tournamentId={tournamentId}
            />
            <button
              type="button"
              disabled={!ready}
              onClick={review}
              className="brutalist-border label-caps bg-electric-violet-strong px-8 py-4 italic text-background shadow-[4px_4px_0_0_var(--color-acid-yellow)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
              aria-describedby={!ready ? "finalize-hint" : undefined}
            >
              Finalize Payouts
            </button>
          </div>

          {phase === "review" && reviewedWinners && (
            <section
              aria-labelledby="settlement-review-heading"
              className="mt-6 rounded-xl border border-primary p-5"
            >
              <h2 id="settlement-review-heading" className="text-lg font-semibold text-on-surface">
                Review settlement
              </h2>
              <p className="mt-2 text-sm text-on-surface-variant">
                {selectionKind === "random" ? "Randomly selected" : "Manually selected"}. Signing
                pays these exact ranked wallets. Amounts are estimates from the confirmed pool and
                may change if new entries or prize funding arrive before settlement.
              </p>
              <ol className="mt-3 space-y-2">
                {reviewedWinners.map((winner, i) => {
                  const amounts = distributionBps.map((b) => (BigInt(pool) * BigInt(b)) / 10000n);
                  amounts[0] = amounts[0]! + BigInt(pool) - amounts.reduce((a, b) => a + b, 0n);
                  return (
                    <li key={winner} className="break-all data-mono text-sm text-on-surface">
                      Rank {i + 1}: {winner} · {distributionBps[i]! / 100}% ·{" "}
                      {formatStroops(amounts[i]!.toString())} {asset}
                    </li>
                  );
                })}
              </ol>
              <div className="mt-4 flex flex-wrap gap-4">
                <button
                  type="button"
                  disabled={!isReferee || expired}
                  onClick={() => void finalize()}
                  className="label-caps rounded-lg bg-primary px-4 py-3 text-on-primary disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  Sign reviewed payouts
                </button>
                <button type="button" onClick={() => setPhase("idle")} className="underline">
                  Back to selection
                </button>
              </div>
            </section>
          )}

          {/* Hints and errors */}
          {!ready && (
            <p id="finalize-hint" className="mt-3 text-sm text-on-surface-variant">
              {!wallet && "Connect referee wallet to enable finalization."}
              {wallet && !isReferee && "Connected wallet is not the referee for this tournament."}
              {wallet &&
                isReferee &&
                (!allFilled || !allDistinct) &&
                `Assign ${slots.length} distinct participants to all payout ranks to enable finalization.`}
            </p>
          )}

          {wallet && !isReferee && (
            <p className="mt-3 text-error" role="alert">
              Connected wallet is not the referee for this tournament.
            </p>
          )}

          {error && (
            <p className="mt-3 text-error" role="alert">
              {error}
            </p>
          )}

          {awaitingConfirmation && (
            <div className="mt-3 text-sm text-on-surface-variant" role="status">
              <p>
                Finalization was submitted and may still confirm. Do not resubmit while its status
                is being checked.
              </p>
              <button
                type="button"
                onClick={() => void refreshSettlementStatus()}
                className="label-caps mt-2 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-electric-violet-strong"
              >
                Check settlement status
              </button>
            </div>
          )}
        </section>

        {/* Candidates sidebar */}
        <aside
          className="glass-panel rounded-xl p-6 lg:col-span-4"
          aria-label="Candidate participants"
        >
          <h2 className="text-lg font-semibold text-on-surface">Candidates</h2>
          <p className="mt-1 text-xs text-on-surface-variant">
            Drag a player to a rank or use Assign.
          </p>
          <div className="mt-4 flex flex-col gap-3" role="list" aria-label="Participants">
            {participants.map((p) => (
              <div key={p.playerAddr} role="listitem">
                <CandidateCard
                  addr={p.playerAddr}
                  name={p.name ?? null}
                  used={assignedSet.has(p.playerAddr)}
                  disabled={!editing}
                  ranks={slots.map((_, index) => index + 1)}
                  onAssign={(rank) => assign(rank, p.playerAddr)}
                />
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Full-screen signing/submitting overlay */}
      <SettlementModal
        open={modalOpen}
        phase={phase === "error" ? "error" : phase === "signing" ? "signing" : "submitting"}
        errorMessage={error}
      />
    </>
  );
}
