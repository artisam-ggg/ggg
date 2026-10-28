"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, X } from "lucide-react";

const AuthFeedbackContext = createContext<((message: string) => void) | null>(null);

export function useAuthFeedback() {
  const notify = useContext(AuthFeedbackContext);
  if (!notify) throw new Error("Auth feedback requires AuthFeedbackProvider");
  return notify;
}

// The root layout keeps this notice mounted across login/signup redirects.
export function AuthFeedbackProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <AuthFeedbackContext.Provider value={setMessage}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-4 top-4 z-[70] mx-auto max-w-md"
      >
        {message && (
          <div className="pointer-events-auto flex items-start gap-3 rounded-xl border border-acid-yellow/40 bg-surface-container p-4 text-sm text-on-surface shadow-2xl">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-acid-yellow" aria-hidden="true" />
            <p className="flex-1 leading-relaxed">{message}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setMessage(null)}
              className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </AuthFeedbackContext.Provider>
  );
}
