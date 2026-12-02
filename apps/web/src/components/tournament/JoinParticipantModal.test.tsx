import { render, screen, fireEvent, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JoinParticipantModal } from "./JoinParticipantModal";

vi.mock("@/components/auth/EmailVerificationControls", () => ({
  EmailVerificationControls: ({
    email,
    playerAddress,
    onVerified,
  }: {
    email: string;
    playerAddress?: string;
    onVerified: (proof: { email: string; token: string; expiresAt: string }) => void;
  }) => (
    <button
      type="button"
      data-wallet={playerAddress}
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

  const WALLET = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
  const OTHER = "GOTHEROTHEROTHEROTHEROTHEROTHEROTHEROTHEROTHEROTHEROT";
  function fillDetails() {
    fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: "Player" } });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1234567890" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
  }

  it("only offers verification after required details and a connected wallet", async () => {
    const onSubmit = vi.fn();
    const onConnectWallet = vi.fn(async () => ({ status: "ready" as const, address: WALLET }));
    const { rerender } = render(
      <JoinParticipantModal
        tournamentId="t_1"
        open
        onClose={vi.fn()}
        onConnectWallet={onConnectWallet}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.queryByRole("button", { name: "Verify test Gmail" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to Wallet" })).toBeDisabled();
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    expect(screen.queryByRole("button", { name: "Verify test Gmail" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect wallet on phone" }));
    });
    expect(onConnectWallet).toHaveBeenCalledWith("mobile");
    // The parent now holds the connected wallet address.
    rerender(
      <JoinParticipantModal
        tournamentId="t_1"
        open
        playerAddress={WALLET}
        onClose={vi.fn()}
        onConnectWallet={onConnectWallet}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Verify Email" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify test Gmail" })).toHaveAttribute(
      "data-wallet",
      WALLET,
    );
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Player",
      contactNumber: "+1234567890",
      email: "player@gmail.com",
      emailVerificationToken: "a".repeat(64),
      playerAddress: WALLET,
      walletTransport: "mobile",
    });
  });

  it("shows a wallet connection error without moving to verification", async () => {
    const onConnectWallet = vi.fn(async () => {
      throw new Error("Wallet connection cancelled");
    });
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open
        onClose={vi.fn()}
        onConnectWallet={onConnectWallet}
        onSubmit={vi.fn()}
      />,
    );
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Wallet connection cancelled");
    expect(screen.getByRole("dialog", { name: "Connect Wallet" })).toBeInTheDocument();
  });

  it("invalidates the proof when the wallet, email or epoch changes", async () => {
    const onSubmit = vi.fn();
    const props = {
      tournamentId: "t_1",
      open: true,
      onClose: vi.fn(),
      onConnectWallet: vi.fn(async () => ({ status: "ready" as const, address: WALLET })),
      onSubmit,
    };
    const { rerender } = render(<JoinParticipantModal {...props} playerAddress={WALLET} />);
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Continue to entry approval" })).toBeEnabled();

    // Wallet changed: the old proof no longer counts.
    rerender(<JoinParticipantModal {...props} playerAddress={OTHER} />);
    expect(
      screen.queryByRole("button", { name: "Continue to entry approval" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/wallet changed/i);
    expect(screen.getByRole("button", { name: "Verify test Gmail" })).toHaveAttribute(
      "data-wallet",
      OTHER,
    );

    // Same wallet again but the parent consumed the proof (new epoch).
    rerender(<JoinParticipantModal {...props} playerAddress={WALLET} verificationEpoch={1} />);
    expect(
      screen.queryByRole("button", { name: "Continue to entry approval" }),
    ).not.toBeInTheDocument();
  });

  it("returns to verification when the email proof expires", async () => {
    vi.useFakeTimers();
    const onSubmit = vi.fn();
    render(
      <JoinParticipantModal
        tournamentId="t_1"
        open
        playerAddress={WALLET}
        onClose={vi.fn()}
        onConnectWallet={vi.fn(async () => ({ status: "ready" as const, address: WALLET }))}
        onSubmit={onSubmit}
      />,
    );
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    expect(screen.getByRole("button", { name: "Continue to entry approval" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60_001));
    expect(
      screen.queryByRole("button", { name: "Continue to entry approval" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify test Gmail" })).toBeInTheDocument();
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
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);
    expect(screen.getByRole("dialog", { name: "Connect Wallet" })).toBeInTheDocument();
    expect(handleSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to details" }));
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "bad" } });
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
