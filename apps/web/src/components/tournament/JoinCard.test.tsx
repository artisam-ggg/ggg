import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("qrcode.react", () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qr" data-value={value} />,
}));

vi.mock("@/lib/wallet", () => ({
  ensureWallet: vi.fn(async () => "GPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERP"),
  signAndSubmit: vi.fn(async () => ({ txHash: "TX" })),
  SubmissionError: class SubmissionError extends Error {
    constructor(
      message: string,
      readonly details: { code: string; txHash?: string; retryable?: boolean },
    ) {
      super(message);
      this.name = "SubmissionError";
    }
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ refresh: vi.fn() })),
}));

import { JoinCard } from "./JoinCard";
import { ensureWallet, signAndSubmit, SubmissionError } from "@/lib/wallet";
import { useRouter } from "next/navigation";

const mockedEnsureWallet = ensureWallet as ReturnType<typeof vi.fn>;
const mockedSignAndSubmit = signAndSubmit as ReturnType<typeof vi.fn>;
const mockedUseRouter = useRouter as ReturnType<typeof vi.fn>;
const PLAYER = "GPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERP";
const OTHER_PLAYER = "GOTHEROTHEROTHEROTHEROTHEROTHEROTHEROTHEROTHEROTHEROT";

function joinBuildResponse() {
  return Response.json({ ok: true, data: { unsignedXdr: "JU", network: "testnet" } });
}

function mockJoinFetch(
  joinHandler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = async () =>
    joinBuildResponse(),
  pendingJoinSubmissions: { tournamentId: string; txHash: string }[] = [],
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).startsWith("/api/participations?")) {
      return Response.json({
        ok: true,
        data: { items: [], pendingJoinSubmissions },
      });
    }
    return joinHandler(input, init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const baseProps = {
  tournamentId: "t_1",
  contractId: "CONTRACTCONTRACTCONTRACTCONTRACTCONTRACTCONTRACTCONTRACTAB",
  entryFee: "10000000",
  asset: "XLM" as const,
  joinUrl: "https://ggg.quest/tournaments/t_1",
  passphrase: "P",
  network: "testnet" as const,
  confirmedParticipants: [] as { playerAddress: string; txHash: string | null }[],
  settlementDeadline: 1_800_000_000,
};

function triggerJoinAndFillModal(name = "TestPlayer", contact = "+1 555-0199") {
  fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
  fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/contact number/i), { target: { value: contact } });
  fireEvent.change(screen.getByLabelText(/email address/i), {
    target: { value: "player@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: /continue to wallet/i }));
}

describe("JoinCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEnsureWallet.mockResolvedValue(PLAYER);
    mockedSignAndSubmit.mockResolvedValue({ txHash: "TX" });
    mockedUseRouter.mockReturnValue({ refresh: vi.fn() });
    mockJoinFetch();
  });

  it("encodes the tournament join URL instead of a direct payment URI", () => {
    render(<JoinCard {...baseProps} />);
    expect(screen.getByRole("heading", { level: 2, name: "Scan to join" })).toHaveClass(
      "text-lg",
      "font-semibold",
    );
    expect(screen.getByRole("heading", { name: "Scan to join" }).parentElement).toHaveClass(
      "justify-between",
    );
    expect(screen.getByTestId("qr")).toHaveAttribute("data-value", baseProps.joinUrl);
    expect(screen.getByRole("link", { name: /open tournament join page/i })).toHaveAttribute(
      "href",
      baseProps.joinUrl,
    );
  });

  it("shows a tournament identifier without rendering the full URL", () => {
    render(<JoinCard {...baseProps} tournamentId="tournament-1234567890" />);

    expect(screen.queryByText(baseProps.joinUrl)).not.toBeInTheDocument();
    expect(screen.getByText("Tournament: tourna…567890")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /copy.*link/i })).not.toBeInTheDocument();
  });

  it("QR tile has accessible aria-label", () => {
    render(<JoinCard {...baseProps} />);
    expect(screen.getByRole("img", { name: /tournament join qr/i })).toBeInTheDocument();
  });

  it("shows Connect Wallet button initially and Join Tournament is disabled", () => {
    render(<JoinCard {...baseProps} />);
    expect(screen.getByRole("button", { name: /connect wallet/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /join tournament/i })).toBeDisabled();
    expect(screen.getByTestId("join-actions")).toHaveClass("flex-col", "items-start");
    expect(screen.getByText(/connect freighter to enable/i)).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText(/freighter transfers the displayed entry fee/i)).toHaveTextContent(
      /cannot access your private key or sign for you/i,
    );
  });

  it("offers public player guidance before wallet authorization or an app login", () => {
    render(<JoinCard {...baseProps} />);

    expect(screen.getByRole("button", { name: "Open player guidelines" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /connect wallet/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sign in|log in/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open player guidelines" }));
    expect(screen.getByRole("dialog", { name: "Join a tournament" })).toBeInTheDocument();
    expect(screen.getByText(/public tournament page/i)).toBeInTheDocument();
    expect(screen.getByText(/approve the join transaction/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /read the full guide/i })).toHaveAttribute(
      "href",
      "https://goodgameguild.gitbook.io/ggg/guides/player",
    );
  });

  it("shows truncated address chip after wallet connected", async () => {
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    // GPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERP → slice(0,6)=GPLAYE, slice(-5)=AYERP
    await waitFor(() => expect(screen.getByText(/GPLAYE…AYERP/)).toBeInTheDocument());
  });

  it("replaces the join action with a compact confirmation when the wallet already joined", async () => {
    render(
      <JoinCard
        {...baseProps}
        confirmedParticipants={[{ playerAddress: PLAYER, txHash: "JOIN_TX" }]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));

    expect(
      await screen.findByRole("heading", { name: /registration confirmed/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /join tournament/i })).not.toBeInTheDocument();
    expect(
      screen.queryByText(/freighter transfers the displayed entry fee/i),
    ).not.toBeInTheDocument();
  });

  it("builds + signs + submits join, then refreshes on success", async () => {
    const mockRefresh = vi.fn();
    mockedUseRouter.mockReturnValue({ refresh: mockRefresh });

    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();

    await waitFor(() =>
      expect(mockedSignAndSubmit).toHaveBeenCalledWith(
        "JU",
        "join",
        "/api/tournaments/t_1/submit",
        "P",
        {
          walletAddress: PLAYER,
          email: "player@example.com",
          username: "TestPlayer",
          contactNumber: "+1 555-0199",
        },
      ),
    );

    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: /registration confirmed/i })).toBeInTheDocument();
    expect(screen.getByText(/1\.0000000 XLM secured in tournament escrow/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /view public tournament/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view transaction receipt/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX",
    );
    expect(screen.getByRole("link", { name: /view my tournaments/i })).toHaveAttribute(
      "href",
      "/participations",
    );
  });

  it("POST /join sends playerAddress, name, and contactNumber in the body", async () => {
    const mockFetch = mockJoinFetch(
      async () =>
        new Response(
          JSON.stringify({ ok: true, data: { unsignedXdr: "JU", network: "testnet" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal("ShadowSniper", "+1-555-987-6543");

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls.find(
      ([request, requestInit]) =>
        request === "/api/tournaments/t_1/join" && requestInit?.method === "POST",
    ) as unknown as [string, RequestInit];
    expect(url).toBe("/api/tournaments/t_1/join");
    expect(JSON.parse(init.body as string)).toEqual({
      playerAddress: PLAYER,
      name: "ShadowSniper",
      contactNumber: "+1-555-987-6543",
      email: "player@example.com",
    });
  });

  it("shows error and no refresh when { ok: false } from /join", async () => {
    const mockRefresh = vi.fn();
    mockedUseRouter.mockReturnValue({ refresh: mockRefresh });

    mockJoinFetch(async () =>
      Response.json({ ok: false, error: "Tournament is full" }, { status: 409 }),
    );

    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Tournament is full"));
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("renders the duplicate-participant message from the API error envelope", async () => {
    mockJoinFetch(async () =>
      Response.json(
        {
          ok: false,
          error: {
            code: "CONFLICT",
            message: "You are already a participant in this tournament.",
          },
        },
        { status: 409 },
      ),
    );

    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "You are already a participant in this tournament.",
      ),
    );
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
  });

  it("Join button is disabled while pending (no double-click)", async () => {
    let resolveFetch!: (value: Response | PromiseLike<Response>) => void;
    mockJoinFetch(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();

    // While fetch is in flight, button should be disabled
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /join tournament/i })).toBeDisabled(),
    );

    // Resolve to clean up
    resolveFetch(
      new Response(JSON.stringify({ ok: false, error: "cancelled" }), {
        status: 409,
        headers: { "content-type": "application/json" },
      }),
    );
  });

  it("keeps a retryable submitted join disabled while confirmation is uncertain", async () => {
    mockedSignAndSubmit.mockRejectedValueOnce(
      new SubmissionError("Confirmation timed out", {
        code: "TX_TIMEOUT",
        txHash: "TX_PENDING",
        retryable: true,
      }),
    );

    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();

    expect(await screen.findByText(/submitted and awaiting confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view submitted transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_PENDING",
    );
    expect(screen.getByRole("button", { name: /join tournament/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
    expect(mockedSignAndSubmit).toHaveBeenCalledOnce();
  });

  it("reconciles a delayed submitted join into the confirmed summary", async () => {
    mockedSignAndSubmit.mockRejectedValueOnce(
      new SubmissionError("Confirmation timed out", {
        code: "TX_TIMEOUT",
        txHash: "TX_PENDING",
        retryable: true,
      }),
    );

    const { rerender } = render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();
    expect(await screen.findByText(/submitted and awaiting confirmation/i)).toBeInTheDocument();

    rerender(
      <JoinCard
        {...baseProps}
        confirmedParticipants={[{ playerAddress: PLAYER, txHash: "TX_PENDING" }]}
      />,
    );

    expect(
      await screen.findByRole("heading", { name: /registration confirmed/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/submitted and awaiting confirmation/i)).not.toBeInTheDocument();
  });

  it("restores a persisted pending guard after reload", async () => {
    mockJoinFetch(undefined, [{ tournamentId: "t_1", txHash: "TX_PENDING" }]);
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));

    expect(await screen.findByText(/submitted and awaiting confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /join tournament/i })).toBeDisabled();
    expect(screen.getByRole("link", { name: /view submitted transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_PENDING",
    );
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
  });

  it("does not leak a confirmed transaction across wallet changes", async () => {
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();
    expect(
      await screen.findByRole("heading", { name: /registration confirmed/i }),
    ).toBeInTheDocument();

    mockedEnsureWallet.mockResolvedValueOnce(OTHER_PLAYER);
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));

    await screen.findByText(/GOTHER…HEROT/);
    expect(
      screen.queryByRole("heading", { name: /registration confirmed/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /join tournament/i })).toBeEnabled();
  });

  it("shows a failed transaction receipt without marking registration confirmed", async () => {
    mockedSignAndSubmit.mockRejectedValueOnce(
      new SubmissionError("Transaction failed on-chain", {
        code: "TX_FAILED",
        txHash: "TX_FAILED",
        retryable: false,
      }),
    );

    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GPLAYE…AYERP/);
    triggerJoinAndFillModal();

    expect(await screen.findByRole("alert")).toHaveTextContent(/transaction failed on-chain/i);
    expect(screen.getByRole("link", { name: /view failed transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_FAILED",
    );
    expect(
      screen.queryByRole("heading", { name: /registration confirmed/i }),
    ).not.toBeInTheDocument();
  });
});
