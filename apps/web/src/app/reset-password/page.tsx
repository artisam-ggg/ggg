"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { passwordSchema } from "@/lib/password-schema";
import { passwordResetTokenSchema } from "@/lib/validation/password-reset";

const inputClass =
  "data-mono w-full rounded-lg border border-surface-variant bg-surface-container px-4 py-2.5 text-on-surface placeholder-on-surface-variant outline-none transition focus:border-primary focus:ring-2 focus:ring-primary focus:scale-[1.01]";
const linkClass =
  "text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow";

/**
 * Month 2 #433: set a new password from an emailed link. The token arrives in
 * the URL fragment (never sent to the server or in a Referer) and is removed
 * from the address bar as soon as the page reads it.
 */
export default function ResetPasswordPage() {
  // undefined while reading the link, null when it has no usable token.
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    window.history.replaceState(null, "", window.location.pathname);
    const parsed = passwordResetTokenSchema.safeParse(raw).success ? raw : null;
    // Strict Mode runs this twice; the second pass sees the cleared hash and keeps the first token.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the browser-only link fragment after hydration.
    setToken((prev) => prev || parsed);
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || !token) return;
    setError(null);
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Choose a different password");
      return;
    }
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { code: string; message: string };
      } | null;
      if (res.ok && body?.ok) {
        setDone(true);
        return;
      }
      setExpired(body?.error?.code === "INVALID_RESET_TOKEN");
      setError(body?.error?.message ?? "Could not reset your password. Please try again.");
    } catch {
      setError("Could not reset your password. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  const requestNewLink = (
    <Link href="/forgot-password" className={linkClass}>
      Request a new link
    </Link>
  );

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-background px-4">
      <div className="kinetic-glass block w-full max-w-[384px] rounded-xl p-8 shadow-2xl">
        <h1 className="text-2xl font-extrabold tracking-tight text-on-surface">
          Choose a new password
        </h1>
        <p className="label-caps mt-1 text-on-surface-variant">Good Game Guild</p>

        {token === null && (
          <div className="mt-8 flex flex-col gap-4 text-sm text-on-surface">
            <p>This reset link is invalid or incomplete.</p>
            <p>{requestNewLink}</p>
          </div>
        )}

        {token && done && (
          <div className="mt-8 flex flex-col gap-4">
            <p
              role="status"
              className="rounded-lg bg-surface-container px-4 py-3 text-sm text-on-surface"
            >
              Your password was reset and you&apos;ve been signed out everywhere. Sign in with your
              new password.
            </p>
            <Link
              href="/login"
              className="label-caps block rounded-lg bg-primary px-6 py-3 text-center font-bold text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
            >
              Sign in
            </Link>
          </div>
        )}

        {token && !done && (
          <form
            noValidate
            onSubmit={handleSubmit}
            aria-busy={pending}
            className="mt-8 flex w-full flex-col gap-6"
          >
            {error && (
              <div
                role="alert"
                className="w-full rounded-lg bg-error-container px-4 py-3 text-sm text-on-error-container"
              >
                <p>{error}</p>
                {expired && <p className="mt-2">{requestNewLink}</p>}
              </div>
            )}
            <div className="flex w-full flex-col gap-1.5">
              <label htmlFor="new-password" className="text-sm font-medium text-on-surface">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                disabled={pending}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                placeholder="At least 10 characters"
              />
            </div>
            <div className="flex w-full flex-col gap-1.5">
              <label htmlFor="confirm-password" className="text-sm font-medium text-on-surface">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                disabled={pending}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={inputClass}
              />
            </div>
            <p className="text-xs text-on-surface-variant">
              Resetting signs you out on every device. It doesn&apos;t change your wallet.
            </p>
            <button
              type="submit"
              disabled={pending}
              className="label-caps w-full rounded-lg bg-primary px-6 py-3 font-bold text-on-primary transition hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex items-center justify-center gap-2">
                {pending && (
                  <LoaderCircle
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                {pending ? "Resetting…" : "Reset password"}
              </span>
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
