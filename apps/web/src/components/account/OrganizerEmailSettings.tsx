"use client";

import { useCallback, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { apiResponseSchema } from "@/lib/api";
import type { VerifiedEmail } from "@/lib/validation/email-verification";
import { EmailVerificationControls } from "@/components/auth/EmailVerificationControls";

type Props = { email: string | null; emailVerifiedAt: string | null };

const saveSchema = apiResponseSchema(
  z.object({ email: z.string().nullable(), emailVerifiedAt: z.string().nullable() }),
);

/**
 * Month 2 #432: add or change the organizer's verified account email. Saving
 * only happens with a fresh verification proof for the new address, so a
 * changed email is always re-verified.
 */
export function OrganizerEmailSettings({ email, emailVerifiedAt }: Props) {
  const router = useRouter();
  const inputId = useId();
  const [current, setCurrent] = useState({ email, emailVerifiedAt });
  const [editing, setEditing] = useState(!email);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const onVerified = useCallback(
    async (proof: VerifiedEmail | null) => {
      if (!proof) return;
      setSaving(true);
      setError(null);
      try {
        const response = await fetch("/api/auth/me/email", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: proof.email, emailVerificationToken: proof.token }),
        });
        const parsed = saveSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error("Could not save your email. Please try again.");
        if (!parsed.data.ok) throw new Error(parsed.data.error.message);
        setCurrent(parsed.data.data);
        setEditing(false);
        setDraft("");
        setSaved(true);
        router.refresh();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not save your email.");
      } finally {
        setSaving(false);
      }
    },
    [router],
  );

  return (
    <section
      aria-labelledby={`${inputId}-heading`}
      className="ph-no-capture space-y-4 rounded-xl border border-outline-variant bg-surface-container-low p-5"
    >
      <div>
        <h2 id={`${inputId}-heading`} className="text-lg font-semibold text-on-surface">
          Account email
        </h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          A verified Gmail address lets you recover your account if you forget your password. It
          does not change your wallet, escrow or tournament permissions.
        </p>
      </div>

      {current.email && current.emailVerifiedAt ? (
        <p className="text-sm text-on-surface">
          <span className="font-semibold wrap-anywhere">{current.email}</span>{" "}
          <span className="text-primary">· verified</span>
        </p>
      ) : (
        <p role="note" className="text-sm text-on-surface-variant">
          No verified email yet. Until you add one, you can&apos;t reset your password yourself.
        </p>
      )}

      {saved && !editing && (
        <p role="status" className="text-sm text-primary">
          Email saved.
        </p>
      )}

      {editing ? (
        <div className="space-y-3">
          <label htmlFor={inputId} className="block text-sm text-on-surface">
            {current.email ? "New Gmail address" : "Gmail address"}
          </label>
          <input
            id={inputId}
            type="email"
            autoComplete="email"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={saving}
            className="milled-input w-full rounded-lg px-3 py-2 text-base text-on-surface"
          />
          <EmailVerificationControls
            key={draft.trim().toLowerCase()}
            email={draft}
            purpose="organizer-enrollment"
            disabled={saving}
            onVerified={onVerified}
          />
          {saving && (
            <p role="status" className="text-xs text-on-surface-variant">
              Saving…
            </p>
          )}
          {current.email && (
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setDraft("");
                setError(null);
              }}
              className="text-sm text-on-surface-variant underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              Cancel
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setEditing(true);
            setSaved(false);
          }}
          className="rounded-lg border border-primary px-3 py-2 text-sm text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          Change email
        </button>
      )}

      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
