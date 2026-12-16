"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import posthog from "posthog-js";
import { credentialsSchema } from "@/lib/auth-schemas";
import { gmailSchema, type VerifiedEmail } from "@/lib/validation/email-verification";
import { EmailVerificationControls } from "@/components/auth/EmailVerificationControls";
import { apiResponseSchema } from "@/lib/api";
import { z } from "zod";
import { LoaderCircle } from "lucide-react";
import { useAuthFeedback } from "@/components/auth/AuthFeedbackProvider";

const registrationResponseSchema = apiResponseSchema(
  z.object({ id: z.string().min(1), username: z.string().min(1) }),
);

export default function RegisterPage() {
  const router = useRouter();
  const notify = useAuthFeedback();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState<VerifiedEmail | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const busy = pending || accountCreated;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    setFieldErrors({});

    // Client-side validation via shared schema
    const parsed = credentialsSchema.safeParse({ username, password });
    if (!parsed.success) {
      const errs: { username?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as "username" | "password";
        if (!errs[field]) errs[field] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    const parsedEmail = gmailSchema.safeParse(email);
    if (!parsedEmail.success || !verifiedEmail || verifiedEmail.email !== parsedEmail.data) {
      setFormError("Verify your Gmail address before creating an account.");
      return;
    }

    setPending(true);
    try {
      // POST to register API (same-origin browser fetch — no extra headers needed)
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: parsed.data.username,
          password: parsed.data.password,
          email: verifiedEmail.email,
          emailVerificationToken: verifiedEmail.token,
        }),
      });

      if (!res) {
        setFormError("Could not create account. Please try again.");
        return;
      }

      const response = registrationResponseSchema.safeParse(await res.json().catch(() => null));
      if (response.success && !response.data.ok) {
        const { code, message } = response.data.error;
        if (code === "USERNAME_TAKEN") {
          // Point at the field to change; the Gmail verification stays valid.
          setFieldErrors({ username: message });
          return;
        }
        if (code === "EMAIL_VERIFICATION_REQUIRED" || code === "EMAIL_ALREADY_REGISTERED")
          setVerifiedEmail(null);
        setFormError(message || "Could not create account. Please try again.");
        return;
      }
      if (!res.ok || !response.success || !response.data.ok) {
        setFormError("Could not create account. Please try again.");
        return;
      }
      const json = response.data;
      setAccountCreated(true);
      notify("Account created successfully. Signing you in…");

      // Auto-login after successful registration
      const signInRes = await signIn("credentials", {
        username: parsed.data.username,
        password: parsed.data.password,
        redirect: false,
      }).catch(() => null);

      if (signInRes?.error || !signInRes?.ok) {
        // Registration succeeded but auto-login failed — send to login page
        notify("Account created successfully. Please sign in to continue.");
        router.push("/login");
        return;
      }

      try {
        if (
          process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN &&
          json.data &&
          localStorage.getItem("ggg_cookie_consent") === "accepted"
        ) {
          posthog.identify(json.data.id, { username: json.data.username, role: "ORGANIZER" });
          posthog.capture("user_registered", { role: "ORGANIZER" });
        }
      } catch {
        // Optional analytics must not turn a completed signup into an error.
      }

      notify("Account created successfully. You're now signed in!");
      router.push("/tournaments");
    } catch (err) {
      console.error(err);
      setFormError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex w-full flex-1 items-center justify-center bg-background px-4 py-12">
      <div className="kinetic-glass block w-full max-w-[384px] rounded-xl p-8 shadow-2xl">
        <h1 className="text-2xl font-extrabold tracking-tight text-on-surface">Create account</h1>
        <p className="label-caps mt-1 text-on-surface-variant">Good Game Guild</p>

        <form
          noValidate
          onSubmit={handleSubmit}
          aria-busy={busy}
          className="mt-8 flex flex-col gap-6 w-full"
        >
          {formError && (
            <p
              id="form-error"
              role="alert"
              className="rounded-lg bg-error-container px-4 py-3 text-sm text-on-error-container w-full"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col gap-1.5 w-full">
            <label htmlFor="username" className="text-sm font-medium text-on-surface">
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              disabled={busy}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-describedby={fieldErrors.username ? "username-error" : undefined}
              aria-invalid={!!fieldErrors.username}
              className="data-mono w-full rounded-lg border border-surface-variant bg-surface-container px-4 py-2.5 text-on-surface placeholder-on-surface-variant outline-none transition focus:border-primary focus:ring-2 focus:ring-primary focus:scale-[1.01]"
              placeholder="your_handle"
            />
            {fieldErrors.username && (
              <p id="username-error" role="alert" className="text-xs text-error">
                {fieldErrors.username}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5 w-full">
            <label htmlFor="password" className="text-sm font-medium text-on-surface">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              disabled={busy}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={fieldErrors.password ? "password-error" : undefined}
              aria-invalid={!!fieldErrors.password}
              className="data-mono w-full rounded-lg border border-surface-variant bg-surface-container px-4 py-2.5 text-on-surface placeholder-on-surface-variant outline-none transition focus:border-primary focus:ring-2 focus:ring-primary focus:scale-[1.01]"
              placeholder="••••••••••"
            />
            {fieldErrors.password && (
              <p id="password-error" role="alert" className="text-xs text-error">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="email" className="text-sm font-medium text-on-surface">
              Gmail address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setVerifiedEmail(null);
              }}
              disabled={busy}
              placeholder="you@gmail.com"
              required
              maxLength={254}
              className="milled-input w-full rounded-lg px-4 py-2.5 text-on-surface focus:outline-primary"
            />
            <EmailVerificationControls
              key={email}
              email={email}
              purpose="signup"
              disabled={busy}
              onVerified={setVerifiedEmail}
              verified={verifiedEmail}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="label-caps w-full mt-2 rounded-lg bg-primary px-6 py-3 text-on-primary font-bold transition hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="inline-flex items-center justify-center gap-2">
              {busy && (
                <LoaderCircle
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              {accountCreated
                ? "Account created. Continuing…"
                : pending
                  ? "Creating account…"
                  : "Create account"}
            </span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-on-surface-variant w-full">
          Already have an account?{" "}
          <Link
            href="/login"
            className="text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-acid-yellow"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
