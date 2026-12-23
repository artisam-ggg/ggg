import { useRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useModalFocus } from "./use-modal-focus";

function Harness({ autoFocus = false }: { autoFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const panel = useRef<HTMLDivElement>(null);
  useModalFocus(panel, open, String(step));
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <button>Behind</button>
      {open && (
        <div ref={panel} tabIndex={-1} role="dialog" aria-label="Test">
          <button onClick={() => setOpen(false)}>Close</button>
          {step === 1 && (
            <button autoFocus={autoFocus} onClick={() => setStep(2)}>
              Next step
            </button>
          )}
          <button>Last</button>
        </div>
      )}
    </>
  );
}

describe("useModalFocus", () => {
  it("moves focus into the dialog when nothing inside has it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("keeps Tab and Shift+Tab inside the dialog", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.tab();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("brings focus back when a step change removes the focused button", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it.each([false, true])("returns focus to the opener on close (autoFocus: %s)", async (auto) => {
    const user = userEvent.setup();
    render(<Harness autoFocus={auto} />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });
});
