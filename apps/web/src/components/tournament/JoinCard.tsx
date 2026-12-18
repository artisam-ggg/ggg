"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { QrTile } from "./QrTile";
import { WalletButton } from "./WalletButton";
import { ContractAddress } from "./ContractAddress";
import { ALREADY_JOINED_WARNING, JoinProgressModal, type JoinPhase } from "./JoinProgressModal";
import { JoinSteps } from "./JoinSteps";
import { JoinParticipantModal } from "./JoinParticipantModal";
import { Guidelines } from "@/components/ui/Guidelines";
import { WalletActionNotice } from "./WalletActionNotice";
import { TestnetReadinessPanel } from "./TestnetReadinessPanel";
import { requiredReadinessStroops } from "@/lib/testnet-readiness";
import { SettlementDeadline } from "./SettlementDeadline";
import { ensureWallet, signAndSubmit, SubmissionError, type WalletTransport } from "@/lib/wallet";
import { captureWalletConnected } from "@/lib/analytics";
import { stellarNetworkLabel } from "@/lib/stellar-network";
import { formatStroops } from "@/lib/format-stroops";
import { apiResponseSchema } from "@/lib/api";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import {
  getMobileWalletPrompt,
  getServerMobileWalletPrompt,
  subscribeMobileWalletPrompt,
} from "@/lib/wallet-mobile";

interface JoinCardProps {
  tournamentId: string;
  contractId: string;
  /** Entry fee in stroops (smallest unit) as a string, e.g. "10000000" = 1 XLM. */
  entryFee: string;
  asset: "XLM" | "USDC";
  /** Public tournament URL encoded in the join QR. */
  joinUrl: string;
  /** Network passphrase — passed from the server shell, not imported here. */
  passphrase: string;
  network: "testnet" | "public";
  /** Confirmed participant wallets and receipts from server/subscriber state. */
  confirmedParticipants: { playerAddress: string; txHash: string | null }[];
  settlementDeadline: number;
  maxParticipants?: number | null;
  confirmedParticipantCount?: number;
}

const REFRESH_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000] as const;

const joinResponseSchema = z.object({
  ok: z.boolean(),
  data: z.object({ unsignedXdr: z.string(), network: z.enum(["testnet", "public"]) }).optional(),
  error: z
    .union([z.string(), z.object({ code: z.string().optional(), message: z.string().optional() })])
    .optional(),
});

const joinEligibilityResponseSchema = apiResponseSchema(
  z.union([
    z.object({ eligible: z.literal(true) }),
    z.object({ eligible: z.literal(false), reason: z.string(), message: z.string() }),
  ]),
);

const DEADLINE_PASSED_MESSAGE =
  "Registration closed: this tournament's settlement deadline has passed.";

const joinStatusResponseSchema = apiResponseSchema(
  z.object({
    pendingJoinSubmissions: z.array(
      z.object({ tournamentId: z.string(), txHash: z.string().min(1) }),
    ),
  }),
);

type JoinTransaction = {
  playerAddress: string;
  txHash: string;
  network: "testnet" | "public";
  status: "pending" | "confirmed" | "failed";
};

/**
 * JoinCard — contract-backed QR join flow (FLOW 02).
 *
 * Composes:
 * - QrTile: a public GGG tournament URL, so scanning leads to the signed
 *   `join_tournament` flow instead of a direct token payment.
 * - ContractAddress: copyable contract address.
 * - WalletButton: connects Varial; provides `playerAddress`.
 * - Join button: POSTs to /api/tournaments/[id]/join, signs XDR via Varial,
 *   submits to /api/tournaments/[id]/submit, then refreshes the page on success.
 * - JoinProgressModal: separates connection, entry approval, and confirmation,
 *   and preserves progress when the player returns from or reopens the wallet.
 */
export function JoinCard(props: JoinCardProps) {
  const router = useRouter();
  const [player, setPlayer] = useState<string | null>(null);
  const [walletTransport, setWalletTransport] = useState<WalletTransport>("auto");
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [phase, setPhase] = useState<JoinPhase>("idle");
  const [showProgress, setShowProgress] = useState(false);
  const walletPrompt = useSyncExternalStore(
    subscribeMobileWalletPrompt,
    getMobileWalletPrompt,
    getServerMobileWalletPrompt,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStep, setErrorStep] = useState<2 | 4 | 5>(2);
  // Bumped whenever a join prepare is sent: the server consumes the email proof
  // then, so the modal must drop it and ask for a fresh verification.
  const [verificationEpoch, setVerificationEpoch] = useState(0);
  const [refreshAttempts, setRefreshAttempts] = useState(0);
  const [transaction, setTransaction] = useState<JoinTransaction | null>(null);
  const [joinStatus, setJoinStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [pendingSubmission, setPendingSubmission] = useState<{ txHash: string } | null>(null);
  const [duplicateWallet, setDuplicateWallet] = useState<string | null>(null);
  // Month 2 #442: set when a recheck finds the tournament no longer joinable
  // (full, past its deadline, cancelled) since the page was rendered.
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const statusRequest = useRef<AbortController | null>(null);
  const joining = useRef(false);
  const joinAttempt = useRef(0);
  const entryApproval = useRef<{ proceed: () => void; cancel: (error: Error) => void } | null>(
    null,
  );
  const buildRequest = useRef<AbortController | null>(null);

  const submitting = ["connecting", "checking", "preparing", "signing", "submitting"].includes(
    phase,
  );
  const capacityFull =
    props.maxParticipants != null &&
    (props.confirmedParticipantCount ??
      new Set(props.confirmedParticipants.map((p) => p.playerAddress)).size) >=
      props.maxParticipants;
  const full = capacityFull || closedReason !== null;
  const confirmedParticipant = player
    ? props.confirmedParticipants.find((participant) => participant.playerAddress === player)
    : undefined;
  const activeTransaction = transaction?.playerAddress === player ? transaction : null;
  const alreadyJoined = confirmedParticipant !== undefined;
  const awaitingConfirmation =
    !alreadyJoined &&
    (phase === "awaitingConfirmation" ||
      activeTransaction?.status === "pending" ||
      pendingSubmission !== null);
  const duplicateRegistration = player !== null && duplicateWallet === player;
  const registered =
    alreadyJoined || activeTransaction?.status === "confirmed" || duplicateRegistration;
  const refreshExhausted = refreshAttempts >= REFRESH_DELAYS_MS.length;
  const tournamentIdentifier =
    props.tournamentId.length > 14
      ? `${props.tournamentId.slice(0, 6)}…${props.tournamentId.slice(-6)}`
      : props.tournamentId;

  useEffect(() => {
    if (!awaitingConfirmation || alreadyJoined || refreshExhausted) return;
    const timeout = setTimeout(() => {
      router.refresh();
      setRefreshAttempts((current) => current + 1);
    }, REFRESH_DELAYS_MS[refreshAttempts]);
    return () => clearTimeout(timeout);
  }, [alreadyJoined, awaitingConfirmation, refreshAttempts, refreshExhausted, router]);

  useEffect(
    () => () => {
      statusRequest.current?.abort();
      buildRequest.current?.abort();
      joinAttempt.current += 1;
      entryApproval.current?.cancel(new Error("Join closed"));
    },
    [],
  );

  async function handleConnected(
    nextPlayer: string | null,
    preserveJoinState = false,
  ): Promise<"ready" | "pending" | "error"> {
    // Wallet-side cancellation must reach the active attempt's catch handler.
    // Resetting its attempt ID here used to discard that recovery state.
    if (!nextPlayer && joining.current) {
      entryApproval.current?.cancel(
        new Error("Your wallet disconnected. Connect again before joining."),
      );
      setJoinStatus("idle");
      return "error";
    }
    statusRequest.current?.abort();
    if (nextPlayer !== player && !preserveJoinState) {
      joinAttempt.current += 1;
      entryApproval.current?.cancel(
        new Error("Your wallet changed. Connect again before joining."),
      );
      entryApproval.current = null;
      buildRequest.current?.abort();
      joining.current = false;
      setShowJoinModal(false);
      setShowProgress(false);
      setPhase("idle");
      setErrorMsg(null);
      setRefreshAttempts(0);
      setTransaction(null);
      setPendingSubmission(null);
      setDuplicateWallet(null);
    }
    setPlayer(nextPlayer);
    if (!nextPlayer) {
      setJoinStatus("idle");
      return "error";
    }

    const controller = new AbortController();
    statusRequest.current = controller;
    setJoinStatus("loading");
    try {
      const response = await fetchWithTimeout(
        `/api/participations?playerAddress=${encodeURIComponent(nextPlayer)}`,
        {
          signal: controller.signal,
        },
      );
      const parsed = joinStatusResponseSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success || !parsed.data.ok) {
        throw new Error("Could not verify prior join submissions");
      }
      const pending = parsed.data.data.pendingJoinSubmissions.find(
        (submission) => submission.tournamentId === props.tournamentId,
      );
      if (controller.signal.aborted) return "error";
      setPendingSubmission(pending ? { txHash: pending.txHash } : null);
      setJoinStatus("ready");
      return pending ? "pending" : "ready";
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      )
        return "error";
      setPendingSubmission(null);
      setJoinStatus("error");
      return "error";
    }
  }

  function closeRegistration(message: string) {
    setClosedReason(message);
    setErrorMsg(message);
    setPhase("ineligible");
    setShowJoinModal(false);
    setShowProgress(true);
    router.refresh();
  }

  /**
   * Month 2 #442: recheck eligibility as a join starts, so a stale page (full,
   * past its deadline, cancelled) closes before a verification email is sent
   * or the wallet is asked to sign. The modal opens at once; the check runs
   * beside it. A failed check does not block: prepare and submit recheck on
   * the server, and a join already being prepared is left to that recheck.
   */
  async function recheckEligibility() {
    try {
      const response = await fetchWithTimeout(
        `/api/tournaments/${props.tournamentId}/join/eligibility`,
        {
          cache: "no-store",
        },
      );
      const parsed = joinEligibilityResponseSchema.safeParse(await response.json());
      if (parsed.success && parsed.data.ok && !parsed.data.data.eligible && !joining.current) {
        closeRegistration(parsed.data.data.message);
      }
    } catch {
      // Network or parse failure: the server-side recheck still applies.
    }
  }

  function startJoin() {
    if (props.settlementDeadline * 1000 <= Date.now()) {
      closeRegistration(DEADLINE_PASSED_MESSAGE);
      return;
    }
    setShowJoinModal(true);
    void recheckEligibility();
  }

  /**
   * Step 2 of the join modal: connect the wallet to learn its address only.
   * No transaction is prepared or signed here. The address is then used to
   * bind the email verification to (email, tournament, wallet).
   */
  async function connectForJoin(
    transport: WalletTransport,
  ): Promise<{ status: "ready"; address: string } | { status: "closed" }> {
    const attempt = ++joinAttempt.current;
    const address = await ensureWallet(props.passphrase, transport);
    if (attempt !== joinAttempt.current) return { status: "closed" };
    setWalletTransport(transport);
    if (address !== player) {
      captureWalletConnected(address, "PLAYER", {
        tournamentId: props.tournamentId,
        network: stellarNetworkLabel(props.passphrase),
      });
    }
    const prior = await handleConnected(address, true);
    if (attempt !== joinAttempt.current) return { status: "closed" };
    if (props.confirmedParticipants.some((participant) => participant.playerAddress === address)) {
      setDuplicateWallet(address);
      setShowJoinModal(false);
      setShowProgress(true);
      setPhase("alreadyJoined");
      return { status: "closed" };
    }
    if (prior === "pending") {
      setShowJoinModal(false);
      setShowProgress(true);
      setPhase("awaitingConfirmation");
      return { status: "closed" };
    }
    if (prior !== "ready")
      throw new Error("Prior join status could not be verified. Please try again.");
    return { status: "ready", address };
  }

  async function handleJoinSubmit({
    name,
    contactNumber,
    email,
    emailVerificationToken,
    playerAddress,
    walletTransport,
  }: {
    name: string;
    contactNumber: string;
    email: string;
    emailVerificationToken: string;
    playerAddress: string;
    walletTransport: WalletTransport;
  }) {
    if (joining.current || submitting || awaitingConfirmation || registered || full) return;
    joining.current = true;
    const attempt = ++joinAttempt.current;
    setShowJoinModal(false);
    setShowProgress(true);
    setErrorMsg(null);
    setErrorStep(2);
    setRefreshAttempts(0);
    setTransaction(null);
    let network: "testnet" | "public" | null = null;
    const address = playerAddress;

    try {
      // The verification is bound to the wallet connected in the modal. If the
      // wallet changed since, the player must verify again for the new wallet.
      if (address !== player)
        throw new Error(
          "Your wallet changed after you verified your email. Verify your Gmail again for this wallet.",
        );
      // Keep a resumable step in the browser rather than immediately sending
      // the wallet's signing request.
      await new Promise<void>((proceed, cancel) => {
        entryApproval.current = { proceed, cancel };
        setPhase("ready");
      });
      if (attempt !== joinAttempt.current) return;
      setPhase("preparing");
      setErrorStep(4);
      // 1. Build unsigned XDR and save the participant's registration details.
      //    The server consumes the email proof here (single use).
      const controller = new AbortController();
      buildRequest.current = controller;
      setVerificationEpoch((epoch) => epoch + 1);
      const buildRes = await fetchWithTimeout(`/api/tournaments/${props.tournamentId}/join`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          playerAddress: address,
          name,
          contactNumber,
          email,
          emailVerificationToken,
        }),
      });
      const built = joinResponseSchema.safeParse(await buildRes.json());
      if (attempt !== joinAttempt.current) return;
      if (!built.success) throw new Error("Failed to build join transaction");
      if (!built.data.ok) {
        if (typeof built.data.error === "object" && built.data.error?.code === "ALREADY_JOINED") {
          setDuplicateWallet(address);
          setPhase("alreadyJoined");
          router.refresh();
          return;
        }
        if (typeof built.data.error === "object" && built.data.error?.code === "JOIN_INELIGIBLE") {
          closeRegistration(built.data.error.message ?? "Registration is closed.");
          return;
        }
        throw new Error(
          typeof built.data.error === "string"
            ? built.data.error
            : (built.data.error?.message ?? "Failed to build join transaction"),
        );
      }
      if (!built.data.data) throw new Error("Failed to build join transaction");
      network = built.data.data.network;

      // 2. Sign (Varial) + submit. signAndSubmit re-checks that the wallet
      //    still matches the verified address before requesting a signature.
      setPhase("signing");
      const result = await signAndSubmit(
        built.data.data.unsignedXdr,
        "join",
        `/api/tournaments/${props.tournamentId}/submit`,
        props.passphrase,
        { walletAddress: address, email, username: name, contactNumber },
        walletTransport,
        (stage) => {
          if (attempt === joinAttempt.current) {
            setPhase(stage);
            if (stage === "submitting") setErrorStep(5);
          }
        },
      );
      if (attempt !== joinAttempt.current) return;

      // 3. Success — refresh so the participant list / pool updates.
      setTransaction({
        playerAddress: address,
        txHash: result.txHash,
        network,
        status: "confirmed",
      });
      setPhase("success");
      setShowProgress(false);
      router.refresh();
    } catch (e: unknown) {
      if (attempt !== joinAttempt.current) return;
      if (e instanceof SubmissionError && e.details.code === "JOIN_INELIGIBLE") {
        closeRegistration(e.message);
        return;
      }
      if (
        e instanceof SubmissionError &&
        e.details.retryable === true &&
        e.details.txHash !== undefined
      ) {
        if (network) {
          setTransaction({
            playerAddress: address,
            txHash: e.details.txHash,
            network,
            status: "pending",
          });
        }
        setPhase("awaitingConfirmation");
        return;
      }
      if (e instanceof SubmissionError && e.details.txHash !== undefined && network) {
        setTransaction({
          playerAddress: address,
          txHash: e.details.txHash,
          network,
          status: "failed",
        });
      }
      setPhase("error");
      setErrorMsg(e instanceof Error ? e.message : "Join failed");
    } finally {
      if (attempt === joinAttempt.current) {
        joining.current = false;
        entryApproval.current = null;
      }
    }
  }

  function onModalClose() {
    setShowProgress(false);
  }

  function continueEntry() {
    const approval = entryApproval.current;
    if (!approval || phase !== "ready") return;
    entryApproval.current = null;
    setPhase("preparing");
    approval.proceed();
  }

  const receiptHash =
    confirmedParticipant?.txHash ?? activeTransaction?.txHash ?? pendingSubmission?.txHash;
  const receiptNetwork = activeTransaction?.network ?? props.network;
  const transactionUrl = receiptHash
    ? `https://stellar.expert/explorer/${receiptNetwork}/tx/${encodeURIComponent(receiptHash)}`
    : null;

  return (
    <div className="kinetic-glass h-full rounded-2xl p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-on-surface">Scan to join</h2>
        <Guidelines journey="player" />
      </div>

      <div className="mt-4 flex flex-col items-start gap-4">
        <QrTile value={props.joinUrl} />

        <ContractAddress value={props.contractId} />
        {props.maxParticipants != null && (
          <p role="status" className="data-mono text-sm text-on-surface">
            {props.confirmedParticipantCount ?? props.confirmedParticipants.length}/
            {props.maxParticipants} confirmed participants ·{" "}
            {Math.max(
              0,
              props.maxParticipants -
                (props.confirmedParticipantCount ?? props.confirmedParticipants.length),
            )}{" "}
            places remaining
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <span className="data-mono text-xs text-on-surface-variant">
            Tournament: {tournamentIdentifier}
          </span>
        </div>

        {!registered && (
          <WalletActionNotice expectedPassphrase={props.passphrase}>
            {props.entryFee === "0"
              ? "Free entry still requires your wallet address and a signed registration. No tournament entry fee is transferred."
              : "Varial transfers the displayed entry fee to this tournament's escrow."}
          </WalletActionNotice>
        )}

        {!registered && !full && (
          <TestnetReadinessPanel
            context="join"
            expectedPassphrase={props.passphrase}
            requiredStroops={requiredReadinessStroops(props.entryFee, props.asset).toString()}
            knownAddress={player}
          />
        )}

        <div data-testid="join-actions" className="flex flex-col items-start gap-3">
          {player && (
            <WalletButton
              key={player}
              initialAddress={player}
              expectedPassphrase={props.passphrase}
              transport={walletTransport}
              disabled={submitting}
              onConnected={(address) => {
                void handleConnected(address);
              }}
              analyticsRole="PLAYER"
              tournamentId={props.tournamentId}
            />
          )}

          {!registered && (
            <button
              type="button"
              onClick={() => {
                if (submitting || phase === "ready" || awaitingConfirmation) setShowProgress(true);
                else startJoin();
              }}
              disabled={full && !submitting && phase !== "ready" && !awaitingConfirmation}
              className="brutalist-border label-caps bg-electric-violet-strong px-6 py-3 italic text-background transition-transform hover:-translate-y-0.5 active:translate-y-0.5 disabled:opacity-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
            >
              {awaitingConfirmation
                ? "View join status"
                : submitting
                  ? "View join progress"
                  : phase === "ready"
                    ? "Continue joining"
                    : closedReason
                      ? "Registration closed"
                      : full
                        ? "Full — registration closed"
                        : "Join Tournament"}
            </button>
          )}
        </div>
        {!registered && (
          <p aria-live="polite" className="text-sm text-on-surface-variant">
            {closedReason
              ? `${closedReason} Nothing was signed and no entry fee was sent.`
              : full
                ? "Full — registration closed. Results and receipts remain available."
                : !player
                  ? "Enter your player details, connect your wallet, then verify Gmail for that wallet before approving your entry."
                  : joinStatus === "loading"
                    ? "Checking this wallet for an earlier join submission."
                    : joinStatus === "error"
                      ? "Prior join status could not be verified. Re-check the wallet before joining."
                      : awaitingConfirmation
                        ? refreshExhausted
                          ? "Join submitted and still processing. Refresh the status; do not submit another transaction."
                          : "Join submitted and awaiting confirmation. Do not submit another transaction."
                        : submitting
                          ? "Join transaction is waiting for wallet or network confirmation."
                          : phase === "ready"
                            ? "Wallet connected. Continue joining to approve your tournament entry."
                            : props.entryFee === "0"
                              ? "Wallet connected. Join Tournament will request your free registration signature."
                              : "Wallet connected. Join Tournament will request the entry-fee transaction."}
          </p>
        )}
        {awaitingConfirmation && refreshExhausted && (
          <button
            type="button"
            onClick={() => router.refresh()}
            className="label-caps rounded-lg border-2 border-outline px-4 py-2 text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline"
          >
            Refresh join status
          </button>
        )}
      </div>

      {registered && (
        <section
          className="mt-4 rounded-xl border border-primary p-4"
          aria-labelledby="join-confirmation-heading"
        >
          <JoinSteps current={5} complete />
          {duplicateRegistration && !showProgress && (
            <p
              role="alert"
              className="mb-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm text-primary"
            >
              {ALREADY_JOINED_WARNING}
            </p>
          )}
          <h2 id="join-confirmation-heading" className="text-lg font-semibold text-on-surface">
            Registration confirmed
          </h2>
          <p className="data-mono mt-2 text-sm text-on-surface" role="status">
            {props.entryFee === "0"
              ? "Free entry confirmed. No entry fee was transferred."
              : `${formatStroops(props.entryFee)} ${props.asset} secured in tournament escrow.`}
          </p>
          <p className="mt-2 text-xs text-on-surface-variant">
            Next expected deadline: <SettlementDeadline seconds={props.settlementDeadline} />
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {transactionUrl && !showProgress && (
              <a
                href={transactionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="label-caps text-on-surface underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                View transaction receipt
              </a>
            )}
            <Link
              href="/participations"
              className="label-caps text-on-surface underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              View my tournaments
            </Link>
          </div>
        </section>
      )}

      {/* Error display — role="alert" for screen readers */}
      {errorMsg && phase === "error" && !showProgress && (
        <div role="alert" className="mt-3 text-sm text-error">
          <p>{errorMsg}</p>
          {activeTransaction?.status === "failed" && transactionUrl && (
            <a
              href={transactionUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              View failed transaction
            </a>
          )}
        </div>
      )}

      {awaitingConfirmation && transactionUrl && !showProgress && (
        <a
          href={transactionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block text-sm text-on-surface underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          View submitted transaction
        </a>
      )}

      <p className="mt-2 text-xs text-on-surface-variant">
        {props.entryFee === "0" ? "Free entry: no tournament entry fee. " : ""}Stellar network
        transaction fees and a supported wallet still apply.
      </p>
      <JoinProgressModal
        open={showProgress && walletPrompt === null && (!registered || phase === "alreadyJoined")}
        phase={phase}
        entryLabel={
          props.entryFee === "0" ? "Free entry" : `${formatStroops(props.entryFee)} ${props.asset}`
        }
        networkLabel={stellarNetworkLabel(props.passphrase)}
        error={errorMsg}
        errorStep={errorStep}
        transactionUrl={transactionUrl}
        onContinue={continueEntry}
        onRetry={() => {
          setShowProgress(false);
          setShowJoinModal(true);
        }}
        onHide={onModalClose}
      />
      <JoinParticipantModal
        open={showJoinModal}
        {...(player ? { playerAddress: player } : {})}
        tournamentId={props.tournamentId}
        key={props.tournamentId}
        onClose={() => setShowJoinModal(false)}
        onConnectWallet={connectForJoin}
        verificationEpoch={verificationEpoch}
        onSubmit={handleJoinSubmit}
        isSubmitting={submitting}
      />
    </div>
  );
}
