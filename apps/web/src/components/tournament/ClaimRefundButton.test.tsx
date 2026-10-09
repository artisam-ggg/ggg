import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signAndSubmit, refresh, MockSubmissionError } = vi.hoisted(() => {
  class MockSubmissionError extends Error {
    constructor(
      message: string,
      readonly details: { code: string; txHash?: string; retryable?: boolean },
    ) {
      super(message);
      this.name = "SubmissionError";
    }
  }
  return {
    signAndSubmit: vi.fn(),
    refresh: vi.fn(),
    MockSubmissionError,
  };
});
vi.mock("@/lib/wallet", () => ({ signAndSubmit, SubmissionError: MockSubmissionError }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("./WalletButton", () => ({
  WalletButton: ({ onConnected }: { onConnected: (address: string) => void }) => (
    <button onClick={() => onConnected("GPLAYER")}>Connect wallet</button>
  ),
}));

import { ClaimRefundButton } from "./ClaimRefundButton";

const baseProps = {
  tournamentId: "t1",
  passphrase: "Testnet",
  entryFee: "10000000",
  asset: "XLM" as const,
  confirmedParticipantAddresses: ["GPLAYER"],
};

describe("ClaimRefundButton", () => {
  it("refreshes and disables another claim when the chain already paid this player", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: "REFUND_ALREADY_CLAIMED",
            message: "This player's refund has already been paid",
          },
        }),
        { status: 409 },
      ),
    );
    render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /claim refund/i })).toBeDisabled();
  });
  it("explains why the claim action starts disabled", () => {
    render(<ClaimRefundButton {...baseProps} />);

    expect(screen.getByRole("button", { name: /claim refund/i })).toBeDisabled();
    expect(screen.getByText(/connect the wallet that joined/i)).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(screen.getByText(/claim refund requests one transaction/i)).toHaveTextContent(
      /cannot access your private key or sign for you/i,
    );
  });

  it("keeps Claim Refund disabled for a wallet without confirmed entitlement", () => {
    render(<ClaimRefundButton {...baseProps} confirmedParticipantAddresses={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));

    expect(screen.getByText(/no confirmed refund entitlement/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /claim refund/i })).toBeDisabled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    signAndSubmit.mockResolvedValue({ txHash: "TX" });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ok: true, data: { unsignedXdr: "XDR" } }), { status: 200 }),
        ),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the claim disabled until subscriber confirmation reaches the component", async () => {
    const { rerender } = render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/waiting for confirmed on-chain event/i),
    );
    expect(screen.getByRole("button", { name: /claim refund/i })).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: /transaction settled/i })).not.toBeInTheDocument();

    rerender(<ClaimRefundButton {...baseProps} confirmedClaimedPlayers={["GPLAYER"]} />);

    const successDialog = screen.getByRole("dialog", { name: /transaction settled/i });
    expect(within(successDialog).getByRole("status")).toHaveTextContent(
      /refund completed successfully: 1\.0000000 xlm returned/i,
    );
    expect(screen.getByRole("button", { name: /close/i })).toHaveFocus();
    expect(screen.getByRole("button", { name: /claim refund/i })).toBeDisabled();
  });

  it("explains a refund asset mismatch without exposing the simulation error", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "ASSET_MISMATCH", message: "Escrow simulation failed" },
        }),
        { status: 422 },
      ),
    );
    render(<ClaimRefundButton {...baseProps} asset="USDC" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/wrong currency or asset.*refunds in usdc/i);
    expect(alert).not.toHaveTextContent(/simulation failed/i);
  });

  it("refreshes canonical state with bounded backoff until confirmation arrives", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));
    await act(async () => Promise.resolve());
    await act(async () => Promise.resolve());

    expect(screen.getByRole("status")).toHaveTextContent(/waiting for confirmed on-chain event/i);
    act(() => vi.advanceTimersByTime(1_000));
    expect(refresh).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(2_000));
    expect(refresh).toHaveBeenCalledTimes(2);

    rerender(<ClaimRefundButton {...baseProps} confirmedClaimedPlayers={["GPLAYER"]} />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/^refund confirmed\.$/i)).toBeInTheDocument();
  });

  it("stops after the bounded polling window and offers a manual status refresh", async () => {
    vi.useFakeTimers();
    render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));
    await act(async () => Promise.resolve());
    await act(async () => Promise.resolve());

    for (const delay of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000]) {
      act(() => vi.advanceTimersByTime(delay));
    }

    expect(refresh).toHaveBeenCalledTimes(8);
    expect(screen.getByRole("status")).toHaveTextContent(/still processing/i);
    const refreshButton = screen.getByRole("button", { name: /refresh refund status/i });
    fireEvent.click(refreshButton);
    expect(refresh).toHaveBeenCalledTimes(9);
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledTimes(9);
  });

  it("cleans up automatic refresh when the component unmounts", async () => {
    vi.useFakeTimers();
    const { unmount } = render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));
    await act(async () => Promise.resolve());
    await act(async () => Promise.resolve());

    unmount();
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps an uncertain hashed submission pending and prevents another transaction", async () => {
    signAndSubmit.mockRejectedValueOnce(
      new MockSubmissionError("Confirmation timed out", {
        code: "TX_TIMEOUT",
        txHash: "TX_PENDING",
        retryable: true,
      }),
    );
    render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/submitted.*still pending/i),
    );
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));
    expect(signAndSubmit).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /claim refund/i })).toBeDisabled();
  });

  it("shows a failed submission separately and allows a deliberate retry", async () => {
    signAndSubmit.mockRejectedValueOnce(
      new MockSubmissionError("Transaction failed on-chain", {
        code: "TX_FAILED",
        txHash: "TX_FAILED",
        retryable: false,
      }),
    );
    render(<ClaimRefundButton {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /claim refund/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /refund submission failed.*transaction failed on-chain/i,
      ),
    );
    expect(screen.getByRole("button", { name: /claim refund/i })).not.toBeDisabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
