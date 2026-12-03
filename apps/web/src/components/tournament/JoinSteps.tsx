import { Check } from "lucide-react";

// Month 2 #431: the wallet is connected (address only) before email verification,
// so the verification can be bound to (email, tournament, wallet).
const steps = ["Details", "Connect wallet", "Verify email", "Approve entry", "Confirmation"];

export function JoinSteps({ current, complete = false }: { current: number; complete?: boolean }) {
  return (
    <ol aria-label="Tournament join progress" className="my-4 grid grid-cols-5 gap-1 sm:gap-2">
      {steps.map((label, index) => {
        const number = index + 1;
        const done = number < current || complete;
        return (
          <li
            key={label}
            aria-current={number === current && !complete ? "step" : undefined}
            className={`min-w-0 text-center text-[10px] sm:text-xs ${done || number === current ? "text-primary" : "text-on-surface-variant"}`}
          >
            <span
              className={`mx-auto mb-1 flex h-6 w-6 items-center justify-center rounded-full border ${number === current ? "border-primary bg-primary/10" : "border-outline-variant"}`}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-label="Completed" /> : number}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}
