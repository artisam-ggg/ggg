"use client";

import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";
import { apiResponseSchema } from "@/lib/api";
import { EMAIL_RESEND_COOLDOWN_SEC } from "@/lib/rate-limit-policies";
import {
  gmailSchema,
  type EmailVerificationPurpose,
  type VerifiedEmail,
} from "@/lib/validation/email-verification";

type Props = {
  email: string;
  purpose: EmailVerificationPurpose;
  tournamentId?: string;
  playerAddress?: string;
  disabled?: boolean;
  verified?: VerifiedEmail | null;
  onVerified: (proof: VerifiedEmail | null) => void;
};
const requestSchema = apiResponseSchema(
  z.object({ challengeId: z.string().uuid(), resendAfter: z.number().int().min(0).max(300) }),
);
const confirmSchema = apiResponseSchema(
  z.object({
    email: gmailSchema,
    token: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.string().datetime(),
  }),
);

export function EmailVerificationControls({
  email,
  purpose,
  tournamentId,
  playerAddress,
  disabled = false,
  verified,
  onVerified,
}: Props) {
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [proof, setProof] = useState<VerifiedEmail | null>(null);
  const activeProof = verified === undefined ? proof : verified;
  const controller = useRef<AbortController | null>(null);
  const codeId = useId();
  const validEmail = gmailSchema.safeParse(email);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    if (!activeProof) return;
    const timer = window.setTimeout(
      () => {
        setProof(null);
        onVerified(null);
        setError("Your verification expired. Request a new code.");
      },
      Math.min(2_147_483_647, Math.max(0, Date.parse(activeProof.expiresAt) - Date.now())),
    );
    return () => window.clearTimeout(timer);
  }, [activeProof, onVerified]);

  async function requestCode() {
    if (!validEmail.success || pending || disabled || cooldown > 0) return;
    setPending(true);
    setError(null);
    setProof(null);
    onVerified(null);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await fetch("/api/email-verification/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          email: validEmail.data,
          purpose,
          ...(purpose === "join" ? { tournamentId, playerAddress } : {}),
        }),
      });
      const parsed = requestSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("Could not send your code. Please try again.");
      if (!parsed.data.ok) {
        // Throttled: show the same countdown as a normal resend, without
        // revealing which limit was hit.
        if (response.status === 429 && !abort.signal.aborted)
          setCooldown(EMAIL_RESEND_COOLDOWN_SEC);
        throw new Error(parsed.data.error.message);
      }
      if (!response.ok) throw new Error("Could not send your code. Please try again.");
      if (abort.signal.aborted) return;
      setChallenge(parsed.data.data.challengeId);
      setCode("");
      setCooldown(parsed.data.data.resendAfter);
    } catch (reason) {
      if (!abort.signal.aborted)
        setError(reason instanceof Error ? reason.message : "Could not send your code.");
    } finally {
      if (!abort.signal.aborted) setPending(false);
    }
  }

  async function confirmCode() {
    if (!challenge || !/^\d{6}$/.test(code) || pending || disabled) return;
    setPending(true);
    setError(null);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await fetch("/api/email-verification/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({ challengeId: challenge, code }),
      });
      const parsed = confirmSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("Could not verify your email. Please try again.");
      if (!parsed.data.ok) throw new Error(parsed.data.error.message);
      if (
        !response.ok ||
        !validEmail.success ||
        parsed.data.data.email !== validEmail.data ||
        Date.parse(parsed.data.data.expiresAt) <= Date.now()
      )
        throw new Error("Email verification does not match. Request a new code.");
      if (abort.signal.aborted) return;
      setProof(parsed.data.data);
      onVerified(parsed.data.data);
    } catch (reason) {
      if (!abort.signal.aborted)
        setError(reason instanceof Error ? reason.message : "Could not verify your email.");
    } finally {
      if (!abort.signal.aborted) setPending(false);
    }
  }

  if (activeProof)
    return (
      <p role="status" className="text-sm text-primary">
        Gmail address verified
      </p>
    );
  return (
    <div
      data-email-verification-private
      className="ph-no-capture space-y-2 rounded-lg border border-outline-variant p-3"
    >
      <p className="text-xs text-on-surface-variant">
        Verify access to your Gmail inbox before continuing.
      </p>
      <button
        type="button"
        onClick={requestCode}
        disabled={!validEmail.success || pending || disabled || cooldown > 0}
        className="rounded-lg border border-primary px-3 py-2 text-sm text-primary disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        {cooldown > 0
          ? `Resend code in ${cooldown}s`
          : challenge
            ? "Resend code"
            : "Send verification code"}
      </button>
      {challenge && (
        <>
          <p role="status" className="text-xs text-on-surface-variant">
            Code sent. Check your Gmail inbox and spam folder. The code expires in 10 minutes.
          </p>
          <label htmlFor={codeId} className="block text-sm text-on-surface">
            Verification code
          </label>
          <input
            id={codeId}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void confirmCode();
              }
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            disabled={pending || disabled}
            className="milled-input w-full rounded-lg px-3 py-2 text-base text-on-surface"
          />
          <button
            type="button"
            onClick={confirmCode}
            disabled={pending || disabled || !/^\d{6}$/.test(code)}
            className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-on-primary disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            Verify code
          </button>
        </>
      )}
      {pending && (
        <p role="status" className="text-xs text-on-surface-variant">
          Please wait…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
