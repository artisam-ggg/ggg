import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/wallet", () => ({
  ensureWallet: vi.fn(async () => "GABCDEFGHIJABCDEFGHIJ"),
}));

vi.mock("@/lib/analytics", () => ({
  captureWalletConnected: vi.fn(),
}));
vi.mock("@/lib/wallet-signup", () => ({ trackWalletSignup: vi.fn() }));

const { disconnectMobileWallet, invalidation } = vi.hoisted(() => ({
  disconnectMobileWallet: vi.fn(async () => {}),
  invalidation: { listener: null as (() => void) | null },
}));
vi.mock("@/lib/wallet-mobile", () => ({
  disconnectMobileWallet,
  subscribeMobileWalletInvalidation: (listener: () => void) => {
    invalidation.listener = listener;
    return () => {
      invalidation.listener = null;
    };
  },
}));

import { WalletButton } from "./WalletButton";
import { ensureWallet } from "@/lib/wallet";
import { captureWalletConnected } from "@/lib/analytics";

const mockedEnsureWallet = ensureWallet as ReturnType<typeof vi.fn>;

describe("WalletButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEnsureWallet.mockResolvedValue("GABCDEFGHIJABCDEFGHIJ");
  });

  it("shows a wallet already connected after player details without requesting access again", () => {
    render(
      <WalletButton
        initialAddress="GABCDEFGHIJABCDEFGHIJ"
        onConnected={vi.fn()}
        expectedPassphrase="P"
      />,
    );
    expect(screen.getByLabelText("Wallet GABCDEFGHIJABCDEFGHIJ")).toBeInTheDocument();
    expect(mockedEnsureWallet).not.toHaveBeenCalled();
  });

  it("renders 'Connect Wallet' button with label-caps class initially", () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    const btn = screen.getByRole("button", { name: /connect wallet/i });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveClass("label-caps");
    expect(screen.getByText(/connect on the configured stellar network/i)).toBeInTheDocument();
  });

  it("disconnects the mobile protocol session when the wallet is disconnected", async () => {
    render(<WalletButton onConnected={vi.fn()} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(await screen.findByRole("button", { name: /disconnect wallet/i }));
    expect(disconnectMobileWallet).toHaveBeenCalledOnce();
  });

  it("clears authorization when a mobile wallet session is invalidated", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByLabelText("Wallet GABCDEFGHIJABCDEFGHIJ");
    // An SDK event arrives independently of the button's handlers.
    const { act } = await import("@testing-library/react");
    act(() => invalidation.listener?.());
    expect(screen.getByRole("button", { name: /connect wallet/i })).toBeInTheDocument();
    expect(onConnected).toHaveBeenLastCalledWith(null);
  });

  it("shows the required network and public-address boundary", () => {
    render(
      <WalletButton onConnected={vi.fn()} expectedPassphrase="Test SDF Network ; September 2015" />,
    );

    expect(screen.getByText(/connect on stellar testnet/i)).toHaveTextContent(
      /public address creates a wallet profile.*transactions require your approval/i,
    );
  });

  it("calls ensureWallet with the provided expectedPassphrase on click", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="Test Network" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(mockedEnsureWallet).toHaveBeenCalledWith("Test Network"));
  });

  it("keeps connection progress visible until approval and then confirms success", async () => {
    let approve!: (address: string) => void;
    mockedEnsureWallet.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        approve = resolve;
      }),
    );
    render(<WalletButton onConnected={vi.fn()} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Wallet" }));
    expect(screen.getByRole("button", { name: /connecting/i })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(/keep this tab open while we finish/i);
    await act(async () => approve("GABCDEFGHIJABCDEFGHIJ"));
    expect(screen.getByRole("status")).toHaveTextContent("Wallet connected successfully.");
    expect(screen.queryByRole("button", { name: /connecting/i })).not.toBeInTheDocument();
  });

  it("calls onConnected with the returned address on success", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(onConnected).toHaveBeenCalledWith("GABCDEFGHIJABCDEFGHIJ"));
    expect(captureWalletConnected).toHaveBeenCalledWith("GABCDEFGHIJABCDEFGHIJ", "UNKNOWN", {
      network: "the configured Stellar network",
    });
  });

  it("passes the flow role, network, and tournament after validating the connection", async () => {
    render(
      <WalletButton
        expectedPassphrase="Test SDF Network ; September 2015"
        onConnected={vi.fn()}
        analyticsRole="REFEREE"
        tournamentId="t_1"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() =>
      expect(captureWalletConnected).toHaveBeenCalledWith("GABCDEFGHIJABCDEFGHIJ", "REFEREE", {
        network: "Stellar Testnet",
        tournamentId: "t_1",
      }),
    );
  });

  it("shows a truncated acid wallet chip after successful connection", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    // GABCDEFGHIJABCDEFGHIJ → slice(0,6)=GABCDE, slice(-5)=FGHIJ
    await waitFor(() => expect(screen.getByText(/GABCDE…FGHIJ/)).toBeInTheDocument());
    expect(screen.queryByText(/connected on/i)).not.toBeInTheDocument();
  });

  it("connected chip has aria-label with full address", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() =>
      expect(screen.getByLabelText("Wallet GABCDEFGHIJABCDEFGHIJ")).toBeInTheDocument(),
    );
  });

  it("updates the connected address when re-checking wallets", async () => {
    const onConnected = vi.fn();
    mockedEnsureWallet
      .mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ")
      .mockResolvedValueOnce("GNEWADDRESSNEWADDRESS");
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));

    await waitFor(() => expect(onConnected).toHaveBeenLastCalledWith("GNEWADDRESSNEWADDRESS"));
    expect(screen.getByLabelText("Wallet GNEWADDRESSNEWADDRESS")).toBeInTheDocument();
  });

  it("keeps the address for display but revokes authorization when re-checking fails", async () => {
    const onConnected = vi.fn();
    mockedEnsureWallet
      .mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ")
      .mockRejectedValueOnce(new Error("Freighter access denied"));
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Freighter access denied");
    expect(screen.getByLabelText("Wallet GABCDEFGHIJABCDEFGHIJ")).toBeInTheDocument();
    expect(screen.getByText(/wallet is not verified/i)).toBeInTheDocument();
    expect(onConnected).toHaveBeenLastCalledWith(null);
  });

  it("disables a stale wallet until a wrong-network re-check succeeds", async () => {
    const onConnected = vi.fn();
    mockedEnsureWallet.mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ").mockRejectedValueOnce(
      Object.assign(new Error("Wrong network"), {
        details: { code: "NETWORK_MISMATCH" },
      }),
    );
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong network");
    expect(onConnected).toHaveBeenLastCalledWith(null);
    expect(screen.getByText(/wallet is not verified/i)).toBeInTheDocument();
    const recheck = screen.getByRole("button", { name: /re-check wallet/i });

    mockedEnsureWallet.mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ");
    fireEvent.click(recheck);

    await waitFor(() => expect(onConnected).toHaveBeenLastCalledWith("GABCDEFGHIJABCDEFGHIJ"));
    expect(screen.queryByText(/wallet is not verified/i)).not.toBeInTheDocument();
  });

  it("acknowledges a re-check when the wallet is unchanged", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Wallet re-checked"));
    expect(onConnected).toHaveBeenCalledTimes(1);
    expect(captureWalletConnected).toHaveBeenCalledTimes(1);
  });

  it("clears the connected address when disconnecting", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /disconnect wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /disconnect wallet/i }));

    expect(onConnected).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("button", { name: /connect wallet/i })).toBeInTheDocument();
  });

  it("captures a new connection after an explicit disconnect", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /disconnect wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /disconnect wallet/i }));
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));

    await waitFor(() => expect(captureWalletConnected).toHaveBeenCalledTimes(2));
  });

  it("ignores a pending re-check after disconnecting", async () => {
    const onConnected = vi.fn();
    let resolveRecheck: (address: string) => void;
    const recheck = new Promise<string>((resolve) => {
      resolveRecheck = resolve;
    });
    mockedEnsureWallet.mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ").mockReturnValueOnce(recheck);
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));
    expect(screen.getByRole("button", { name: /re-checking/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /disconnect wallet/i }));
    resolveRecheck!("GNEWADDRESSNEWADDRESS");

    await waitFor(() => expect(onConnected).toHaveBeenLastCalledWith(null));
    expect(screen.getByRole("button", { name: /connect wallet/i })).toBeInTheDocument();
  });

  it("serializes rapid re-check attempts", async () => {
    const onConnected = vi.fn();
    let resolveRecheck: (address: string) => void;
    const recheck = new Promise<string>((resolve) => {
      resolveRecheck = resolve;
    });
    mockedEnsureWallet.mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ").mockReturnValueOnce(recheck);
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    const recheckButton = screen.getByRole("button", { name: /re-check wallet/i });
    fireEvent.click(recheckButton);
    fireEvent.click(recheckButton);
    expect(mockedEnsureWallet).toHaveBeenCalledTimes(2);
    resolveRecheck!("GNEWADDRESSNEWADDRESS");

    await waitFor(() =>
      expect(screen.getByLabelText("Wallet GNEWADDRESSNEWADDRESS")).toBeInTheDocument(),
    );
  });

  it("clears a re-check error when disconnecting", async () => {
    const onConnected = vi.fn();
    mockedEnsureWallet
      .mockResolvedValueOnce("GABCDEFGHIJABCDEFGHIJ")
      .mockRejectedValueOnce(new Error("Freighter access denied"));
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByRole("button", { name: /re-check wallet/i });
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: /disconnect wallet/i }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error message when ensureWallet throws", async () => {
    const onConnected = vi.fn();
    mockedEnsureWallet.mockRejectedValueOnce(new Error("Freighter not installed"));
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Freighter not installed"),
    );
    expect(onConnected).not.toHaveBeenCalled();
    expect(captureWalletConnected).not.toHaveBeenCalled();
  });

  it("replaces connect with wallet controls after address is set", async () => {
    const onConnected = vi.fn();
    render(<WalletButton onConnected={onConnected} expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /connect wallet/i })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: /re-check wallet/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /disconnect wallet/i })).toBeInTheDocument();
  });
});
