"use client";

import { useState, useId, useEffect, useLayoutEffect, useRef } from "react";
import { Portal } from "radix-ui";
import { Lock, User, Phone, Mail, X, ShieldCheck, Wallet, Smartphone } from "lucide-react";
import { validateParticipantName, validateContactNumber } from "@/lib/validation/name-filter";

import { participantEmailSchema } from "@/lib/validation/tournament";
import { EmailVerificationControls } from "@/components/auth/EmailVerificationControls";
import type { VerifiedEmail } from "@/lib/validation/email-verification";
import type { WalletTransport } from "@/lib/wallet";
import { JoinSteps } from "./JoinSteps";

interface JoinParticipantModalProps {
  open: boolean;
  playerAddress?: string;
  tournamentId: string;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    contactNumber: string;
    email: string;
    emailVerificationToken: string;
    walletTransport: WalletTransport;
  }) => void;
  isSubmitting?: boolean;
}

export function JoinParticipantModal({
  open,
  playerAddress,
  tournamentId,
  onClose,
  onSubmit,
  isSubmitting = false,
}: JoinParticipantModalProps) {
  const [name, setName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [email, setEmail] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState<VerifiedEmail | null>(null);
  const [step, setStep] = useState<"details" | "wallet">("details");
  const [touchedEmail, setTouchedEmail] = useState(false);
  const emailId = useId();
  const [touchedName, setTouchedName] = useState(false);
  const [touchedContact, setTouchedContact] = useState(false);

  const titleId = useId();
  const nameId = useId();
  const contactId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (open && panel.current) panel.current.scrollTop = 0;
  }, [open, step, verifiedEmail]);

  useEffect(() => {
    if (!verifiedEmail) return;
    const timer = window.setTimeout(
      () => setVerifiedEmail(null),
      Math.min(2_147_483_647, Math.max(0, Date.parse(verifiedEmail.expiresAt) - Date.now())),
    );
    return () => window.clearTimeout(timer);
  }, [verifiedEmail]);

  // Close on Escape key press when not submitting
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, isSubmitting, onClose]);

  if (!open) return null;

  const truncatedAddress =
    playerAddress && playerAddress.length > 14
      ? `${playerAddress.slice(0, 6)}…${playerAddress.slice(-6)}`
      : playerAddress;

  const nameValidation = validateParticipantName(name);
  const contactValidation = validateContactNumber(contactNumber);

  const isNameValid = nameValidation.valid;
  const isContactValid = contactValidation.valid;
  const emailValidation = participantEmailSchema.safeParse(email);
  const canSubmit =
    isNameValid &&
    isContactValid &&
    emailValidation.success &&
    verifiedEmail?.email === emailValidation.data &&
    !isSubmitting;
  const showWalletStep = step === "wallet" && canSubmit;

  function handleVerified(proof: VerifiedEmail | null) {
    const currentProof = proof && Date.parse(proof.expiresAt) > Date.now() ? proof : null;
    setVerifiedEmail(currentProof);
    if (
      currentProof &&
      emailValidation.success &&
      currentProof.email === emailValidation.data &&
      isNameValid &&
      isContactValid &&
      !isSubmitting
    ) {
      setStep("wallet");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setStep("wallet");
  }

  function connectWallet(walletTransport: WalletTransport) {
    if (!canSubmit || !verifiedEmail) return;
    if (Date.parse(verifiedEmail.expiresAt) <= Date.now()) {
      setVerifiedEmail(null);
      return;
    }
    onSubmit({
      name: name.trim(),
      contactNumber: contactNumber.trim(),
      email: verifiedEmail.email,
      emailVerificationToken: verifiedEmail.token,
      walletTransport,
    });
  }

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-md overflow-y-auto"
    >
      <div
        ref={panel}
        className="relative w-full max-w-[390px] sm:max-w-[420px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[88vh] overflow-y-auto overscroll-contain rounded-2xl border border-outline-variant/80 bg-surface p-4 sm:p-5 shadow-2xl kinetic-glass flex flex-col"
      >
        {/* Header Bar */}
        <div className="flex items-start justify-between gap-3 pb-2 border-b border-outline-variant/30">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="label-caps text-[10px] text-acid-yellow font-bold tracking-wider flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Player Registration
              </span>
            </div>
            <h2
              id={titleId}
              className="text-lg sm:text-xl font-bold tracking-tight text-on-surface mt-0.5"
            >
              {showWalletStep ? "Connect Wallet" : "Join Tournament"}
            </h2>
            {playerAddress ? (
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="data-mono text-[11px] text-on-surface-variant flex items-center gap-1.5 rounded-md bg-surface-container-lowest px-2 py-0.5 border border-outline-variant/50">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-acid-yellow animate-pulse"
                    aria-hidden="true"
                  />
                  <span className="text-[10px] uppercase font-bold text-outline">Wallet:</span>
                  <span className="text-acid-yellow font-medium">{truncatedAddress}</span>
                </span>
              </div>
            ) : !showWalletStep ? (
              <p className="mt-2 text-xs text-on-surface-variant">
                Enter your details and verify Gmail before continuing to your wallet. Each Gmail
                address and wallet can join this tournament once.
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
            className="rounded-lg p-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-variant/40 transition-colors disabled:opacity-40 min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <JoinSteps current={showWalletStep ? 2 : 1} />
        {showWalletStep ? (
          <div className="mt-4 space-y-3">
            <p role="status" className="text-sm text-primary">
              Gmail verified. Connect your wallet to proceed with joining the tournament.
            </p>
            <p className="text-xs text-on-surface-variant">
              First approve the wallet connection in Varial, then return here. You will review
              and approve your tournament entry in the next step.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => connectWallet("auto")}
              disabled={isSubmitting}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-semibold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40"
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Connect Varial
            </button>
            <p className="text-xs text-on-surface-variant">
              Use the browser extension or open the Varial app on this phone.
            </p>
            <button
              type="button"
              onClick={() => connectWallet("mobile")}
              disabled={isSubmitting}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-primary px-4 py-3 font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Connect wallet on phone
            </button>
            <p className="text-xs text-on-surface-variant">
              Scan a QR code with Varial on your phone, or open the app on this device.
            </p>
            <button
              type="button"
              onClick={() => setStep("details")}
              className="min-h-11 w-full rounded-lg px-4 py-2 text-sm text-on-surface-variant underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Back to details
            </button>
          </div>
        ) : (
          <>
            {/* Slim Confidentiality Notice */}
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-outline-variant/50 bg-surface-container-low px-2.5 py-2 text-xs text-on-surface-variant">
              <Lock className="h-3.5 w-3.5 shrink-0 text-acid-yellow mt-0.5" aria-hidden="true" />
              <p className="text-[11px] leading-tight">
                <strong className="font-semibold text-on-surface">Confidentiality Notice:</strong>{" "}
                Contact number and email address are shared with the tournament organizer and are
                not public. If you accept optional analytics, your participant name (username),
                email address, and contact number are also sent to PostHog with your wallet address
                and transaction details after a successful join.
              </p>
            </div>

            {/* Form Fields */}
            <form onSubmit={handleSubmit} className="mt-3.5 space-y-3">
              {/* Participant Name Field */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor={nameId}
                    className="label-caps text-[11px] text-on-surface flex items-center gap-1.5"
                  >
                    <User className="h-3 w-3 text-acid-yellow" aria-hidden="true" />
                    Participant Name
                  </label>
                  <span className="data-mono text-[10px] text-on-surface-variant/70">
                    {name.length}/50
                  </span>
                </div>
                <input
                  id={nameId}
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setTouchedName(true);
                  }}
                  onBlur={() => setTouchedName(true)}
                  placeholder="e.g. ShadowStriker99"
                  maxLength={50}
                  disabled={isSubmitting}
                  className={`milled-input mt-1 w-full rounded-lg h-9 px-3 text-base sm:text-xs text-on-surface placeholder:text-on-surface-variant/40 focus:border-acid-yellow focus:outline-none transition-all ${
                    touchedName && !isNameValid ? "border-error focus:border-error" : ""
                  }`}
                />
                {touchedName && !isNameValid && nameValidation.error ? (
                  <p role="alert" className="mt-1 text-[11px] text-error font-medium leading-tight">
                    {nameValidation.error}
                  </p>
                ) : (
                  <p className="mt-1 text-[10px] text-on-surface-variant/70 leading-tight">
                    Public display name on tournament dashboard.
                  </p>
                )}
              </div>

              {/* Contact Number Field */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor={contactId}
                    className="label-caps text-[11px] text-on-surface flex items-center gap-1.5"
                  >
                    <Phone className="h-3 w-3 text-acid-yellow" aria-hidden="true" />
                    Contact Number
                  </label>
                  <span className="data-mono text-[10px] text-on-surface-variant/70">
                    {contactNumber.length}/30
                  </span>
                </div>
                <input
                  id={contactId}
                  type="text"
                  required
                  value={contactNumber}
                  onChange={(e) => {
                    setContactNumber(e.target.value);
                    setTouchedContact(true);
                  }}
                  onBlur={() => setTouchedContact(true)}
                  placeholder="e.g. +1 555-0199 or @telegram"
                  maxLength={30}
                  disabled={isSubmitting}
                  className={`milled-input mt-1 w-full rounded-lg h-9 px-3 text-base sm:text-xs text-on-surface placeholder:text-on-surface-variant/40 focus:border-acid-yellow focus:outline-none transition-all ${
                    touchedContact && !isContactValid ? "border-error focus:border-error" : ""
                  }`}
                />
                {touchedContact && !isContactValid && contactValidation.error ? (
                  <p role="alert" className="mt-1 text-[11px] text-error font-medium leading-tight">
                    {contactValidation.error}
                  </p>
                ) : (
                  <p className="mt-1 text-[10px] text-on-surface-variant/70 leading-tight">
                    Phone, WhatsApp, or handle for match coordination.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={emailId}
                  className="label-caps text-[11px] text-on-surface flex items-center gap-1.5"
                >
                  <Mail className="h-3 w-3 text-acid-yellow" aria-hidden="true" />
                  Email Address
                </label>
                <input
                  id={emailId}
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setVerifiedEmail(null);
                    setTouchedEmail(true);
                  }}
                  onBlur={() => setTouchedEmail(true)}
                  placeholder="e.g. player@gmail.com"
                  maxLength={254}
                  disabled={isSubmitting}
                  aria-invalid={touchedEmail && !emailValidation.success}
                  aria-describedby={`${emailId}-help`}
                  className={`milled-input mt-1 w-full rounded-lg h-9 px-3 text-base sm:text-xs text-on-surface placeholder:text-on-surface-variant/40 focus:border-acid-yellow focus:outline-none transition-all ${touchedEmail && !emailValidation.success ? "border-error focus:border-error" : ""}`}
                />
                <p
                  id={`${emailId}-help`}
                  role={touchedEmail && !emailValidation.success ? "alert" : undefined}
                  className={`mt-1 text-[11px] leading-tight ${touchedEmail && !emailValidation.success ? "text-error" : "text-on-surface-variant/70"}`}
                >
                  {touchedEmail && !emailValidation.success
                    ? emailValidation.error.issues[0]?.message
                    : "A verified Gmail address is required for tournament coordination."}
                </p>
              </div>

              {/* Action Buttons: Responsive mobile-stack, desktop-inline */}
              <EmailVerificationControls
                key={`${tournamentId}:${email}`}
                email={email}
                purpose="join"
                tournamentId={tournamentId}
                disabled={isSubmitting}
                onVerified={handleVerified}
                verified={verifiedEmail}
              />
              <div className="mt-4 pt-3 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="w-full sm:w-auto h-9 px-3.5 rounded-lg border border-outline-variant/70 text-xs font-semibold uppercase tracking-wider text-on-surface hover:bg-surface-variant/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow disabled:opacity-40 transition-colors flex items-center justify-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full sm:w-auto h-9 px-4 brutalist-border label-caps bg-electric-violet-strong text-background transition-transform active:translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow flex items-center justify-center text-xs italic font-bold"
                >
                  {isSubmitting ? "Preparing…" : "Continue to Wallet"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );

  return <Portal.Root asChild>{modal}</Portal.Root>;
}
