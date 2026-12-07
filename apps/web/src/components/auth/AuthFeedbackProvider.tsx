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
        className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)_+_1rem)] z-[70] mx-auto max-w-[448px]"
      >
        {message && (
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-acid-yellow/40 bg-surface-container p-4 text-sm text-on-surface shadow-2xl">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-acid-yellow" aria-hidden="true" />
            <p className="min-w-0 flex-1 break-words leading-relaxed">{message}</p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setMessage(null)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </AuthFeedbackContext.Provider>
  );
}
