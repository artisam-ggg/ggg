import { render, screen, fireEvent, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JoinParticipantModal } from "./JoinParticipantModal";

vi.mock("@/components/auth/EmailVerificationControls", () => ({
  EmailVerificationControls: ({
    email,
    onVerified,
  }: {
    email: string;
    onVerified: (proof: { email: string; token: string; expiresAt: string }) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onVerified({
          email,
          token: "a".repeat(64),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        })
      }
    >
      Verify test Gmail
    </button>
  ),
}));

describe("JoinParticipantModal", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps wallet choices unavailable when email is verified before required details", () => {
    const onSubmit = vi.fn();
    render(<JoinParticipantModal tournamentId="t_1" open onClose={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    expect(screen.queryByRole("button", { name: "Connect Freighter" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to Wallet" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: "Player" } });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1234567890" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect wallet on phone" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ walletTransport: "mobile" }));
  });

  it("returns to verification when the email proof expires at the wallet choices", () => {
    vi.useFakeTimers();
    const onSubmit = vi.fn();
    render(<JoinParticipantModal tournamentId="t_1" open onClose={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: "Player" } });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1234567890" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    expect(screen.getByRole("dialog", { name: "Connect Wallet" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60_001));
    expect(screen.getByRole("dialog", { name: "Join Tournament" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to Wallet" })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not render when open is false", () => {
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={false}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders modal dialog and requires name and contact number", () => {
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(/participant name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/contact number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeRequired();
    expect(screen.getByText(/confidentiality notice/i)).toBeInTheDocument();
    expect(screen.getByText(/also sent to PostHog.*after a successful join/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue to wallet/i })).toBeDisabled();
  });

  it("shows error and keeps submit disabled when name contains profanity", () => {
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const nameInput = screen.getByLabelText(/participant name/i);
    const contactInput = screen.getByLabelText(/contact number/i);

    fireEvent.change(nameInput, { target: { value: "bad_f_u_c_k" } });
    fireEvent.change(contactInput, { target: { value: "+1234567890" } });

    expect(screen.getByText(/prohibited or offensive language/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue to wallet/i })).toBeDisabled();
  });

  it("submits valid name and contact number", () => {
    const handleSubmit = vi.fn();
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={vi.fn()}
        onSubmit={handleSubmit}
      />,
    );

    const nameInput = screen.getByLabelText(/participant name/i);
    const contactInput = screen.getByLabelText(/contact number/i);
    const submitBtn = screen.getByRole("button", { name: /continue to wallet/i });

    fireEvent.change(nameInput, { target: { value: "CoolPlayer99" } });
    fireEvent.change(contactInput, { target: { value: "+1-555-0123" } });

    expect(submitBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "invalid" } });
    expect(submitBtn).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/valid Gmail/i);
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    expect(submitBtn).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    expect(screen.getByRole("dialog", { name: "Connect Wallet" })).toBeInTheDocument();
    expect(handleSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Connect Freighter" }));

    expect(handleSubmit).toHaveBeenCalledWith({
      name: "CoolPlayer99",
      contactNumber: "+1-555-0123",
      email: "player@gmail.com",
      emailVerificationToken: "a".repeat(64),
      walletTransport: "auto",
    });
    fireEvent.click(screen.getByRole("button", { name: "Back to details" }));
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "other@gmail.com" },
    });
    expect(screen.getByRole("button", { name: /continue to wallet/i })).toBeDisabled();
  });

  it("triggers onClose when Cancel is clicked", () => {
    const handleClose = vi.fn();
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={handleClose}
        onSubmit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(handleClose).toHaveBeenCalledOnce();
  });

  it("triggers onClose when Escape key is pressed", () => {
    const handleClose = vi.fn();
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={handleClose}
        onSubmit={vi.fn()}
      />,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(handleClose).toHaveBeenCalledOnce();
  });

  it("triggers onClose when clicking the modal backdrop", () => {
    const handleClose = vi.fn();
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={handleClose}
        onSubmit={vi.fn()}
      />,
    );

    const dialogBackdrop = screen.getByRole("dialog");
    fireEvent.click(dialogBackdrop);
    expect(handleClose).toHaveBeenCalledOnce();
  });

  it("updates character counters when typing name and contact", () => {
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open={true}
        playerAddress="GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText("0/50")).toBeInTheDocument();
    expect(screen.getByText("0/30")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: "Apex" } });
    expect(screen.getByText("4/50")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/contact number/i), { target: { value: "+12345" } });
    expect(screen.getByText("6/30")).toBeInTheDocument();
  });
});
