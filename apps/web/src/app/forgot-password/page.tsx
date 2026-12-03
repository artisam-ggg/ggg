"use client";

import { useState } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { passwordResetRequestSchema } from "@/lib/validation/password-reset";

const inputClass =
  "data-mono w-full rounded-lg border border-surface-variant bg-surface-container px-4 py-2.5 text-on-surface placeholder-on-surface-variant outline-none transition focus:border-primary focus:ring-2 focus:ring-primary focus:scale-[1.01]";
const linkClass =
  "text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow";

/** Month 2 #433: Forgot Password. The confirmation is the same whether or not an account matched. */
export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    const parsed = passwordResetRequestSchema.safeParse({ identifier });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter your username or email");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: { message: string };
        error?: { message: string };
      } | null;
      if (res.ok && body?.ok && body.data) setSent(body.data.message);
      else setError(body?.error?.message ?? "Could not send a reset link. Please try again.");
    } catch {
      setError("Could not send a reset link. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-background px-4">
      <div className="kinetic-glass block w-full max-w-[384px] rounded-xl p-8 shadow-2xl">
        <h1 className="text-2xl font-extrabold tracking-tight text-on-surface">Forgot password</h1>
        <p className="label-caps mt-1 text-on-surface-variant">Good Game Guild</p>

        {sent ? (
          <p
            role="status"
            className="mt-8 rounded-lg bg-surface-container px-4 py-3 text-sm text-on-surface"
          >
            {sent}
          </p>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit}
            aria-busy={pending}
            className="mt-8 flex w-full flex-col gap-6"
          >
            <p className="text-sm text-on-surface-variant">
              We&apos;ll email a reset link to the verified email on your organizer account. No
              verified email yet? Sign in and add one from your account page first.
            </p>
            {error && (
              <p
                role="alert"
                className="w-full rounded-lg bg-error-container px-4 py-3 text-sm text-on-error-container"
              >
                {error}
              </p>
            )}
            <div className="flex w-full flex-col gap-1.5">
              <label htmlFor="identifier" className="text-sm font-medium text-on-surface">
                Username or email
              </label>
              <input
                id="identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                disabled={pending}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className={inputClass}
                placeholder="your_handle or you@gmail.com"
              />
            </div>
            <button
              type="submit"
              disabled={pending}
              className="label-caps mt-2 w-full rounded-lg bg-primary px-6 py-3 font-bold text-on-primary transition hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex items-center justify-center gap-2">
                {pending && (
                  <LoaderCircle
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                {pending ? "Sending…" : "Send reset link"}
              </span>
            </button>
          </form>
        )}

        <p className="mt-6 w-full text-center text-sm text-on-surface-variant">
          <Link href="/login" className={linkClass}>
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
