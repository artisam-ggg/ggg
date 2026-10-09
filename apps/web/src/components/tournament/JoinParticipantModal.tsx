"use client";

import { useState, useId } from "react";
import { Lock, User, Phone, X } from "lucide-react";
import {
  validateParticipantName,
  validateContactNumber,
} from "@/lib/validation/name-filter";

interface JoinParticipantModalProps {
  open: boolean;
  playerAddress: string;
  onClose: () => void;
  onSubmit: (data: { name: string; contactNumber: string }) => void;
  isSubmitting?: boolean;
}

export function JoinParticipantModal({
  open,
  playerAddress,
  onClose,
  onSubmit,
  isSubmitting = false,
}: JoinParticipantModalProps) {
  const [name, setName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [touchedName, setTouchedName] = useState(false);
  const [touchedContact, setTouchedContact] = useState(false);

  const titleId = useId();
  const nameId = useId();
  const contactId = useId();

  if (!open) return null;

  const truncatedAddress =
    playerAddress.length > 14
      ? `${playerAddress.slice(0, 6)}…${playerAddress.slice(-6)}`
      : playerAddress;

  const nameValidation = validateParticipantName(name);
  const contactValidation = validateContactNumber(contactNumber);

  const isNameValid = nameValidation.valid;
  const isContactValid = contactValidation.valid;
  const canSubmit = isNameValid && isContactValid && !isSubmitting;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    onSubmit({
      name: name.trim(),
      contactNumber: contactNumber.trim(),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-outline-variant bg-surface p-6 shadow-2xl kinetic-glass">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close"
          className="absolute right-4 top-4 p-1 text-on-surface-variant transition-colors hover:text-on-surface disabled:opacity-40"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Header */}
        <div>
          <h2 id={titleId} className="text-xl font-bold tracking-tight text-on-surface">
            Join Tournament
          </h2>
          <p className="mt-1 text-xs text-on-surface-variant">
            Connected Wallet:{" "}
            <span className="data-mono font-medium text-acid-yellow">
              {truncatedAddress}
            </span>
          </p>
        </div>

        {/* Confidentiality Notice */}
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-outline-variant/60 bg-surface-variant/40 p-3 text-xs text-on-surface-variant">
          <Lock className="h-4 w-4 shrink-0 text-electric-violet" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-on-surface font-semibold">Confidentiality Notice:</strong> Your
            contact number is confidential and visible only to the tournament organizer for event
            coordination. It is never displayed publicly or stored on-chain.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Participant Name Field */}
          <div>
            <label
              htmlFor={nameId}
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface"
            >
              <User className="h-3.5 w-3.5 text-acid-yellow" aria-hidden="true" />
              Participant Name
            </label>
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
              className="mt-1.5 w-full rounded-lg border border-outline bg-background/60 px-3.5 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-acid-yellow focus:outline-none focus:ring-1 focus:ring-acid-yellow"
            />
            {touchedName && !isNameValid && nameValidation.error && (
              <p role="alert" className="mt-1 text-xs text-error font-medium">
                {nameValidation.error}
              </p>
            )}
            <p className="mt-1 text-[11px] text-on-surface-variant">
              This name will be displayed in the public tournament dashboard alongside your wallet.
            </p>
          </div>

          {/* Contact Number Field */}
          <div>
            <label
              htmlFor={contactId}
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface"
            >
              <Phone className="h-3.5 w-3.5 text-acid-yellow" aria-hidden="true" />
              Contact Number
            </label>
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
              placeholder="e.g. +1 555-0199 or @telegram_handle"
              maxLength={30}
              disabled={isSubmitting}
              className="mt-1.5 w-full rounded-lg border border-outline bg-background/60 px-3.5 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-acid-yellow focus:outline-none focus:ring-1 focus:ring-acid-yellow"
            />
            {touchedContact && !isContactValid && contactValidation.error && (
              <p role="alert" className="mt-1 text-xs text-error font-medium">
                {contactValidation.error}
              </p>
            )}
            <p className="mt-1 text-[11px] text-on-surface-variant">
              Phone number, WhatsApp, or contact handle for match scheduling.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="mt-6 flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-outline px-4 py-2 text-xs font-semibold uppercase tracking-wider text-on-surface hover:bg-surface-variant/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="brutalist-border label-caps bg-electric-violet-strong px-5 py-2.5 italic text-background transition-transform hover:-translate-y-0.5 active:translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
            >
              {isSubmitting ? "Preparing…" : "Continue to Wallet"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
