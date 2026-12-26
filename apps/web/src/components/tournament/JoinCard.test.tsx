import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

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
        onVerified({ email, token: "a".repeat(64), expiresAt: "2099-01-01T00:00:00.000Z" })
      }
    >
      Verify test Gmail
    </button>
  ),
}));

vi.mock("@/lib/analytics", () => ({ captureWalletConnected: vi.fn() }));
vi.mock("@/lib/wallet-signup", () => ({ trackWalletSignup: vi.fn() }));
vi.mock("./TestnetReadinessPanel", () => ({ TestnetReadinessPanel: () => null }));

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
import { trackWalletSignup } from "@/lib/wallet-signup";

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
    // #442: the read-only eligibility recheck is a GET on the join route.
    if (String(input) === "/api/tournaments/t_1/join/eligibility") {
      return Response.json({ ok: true, data: { eligible: true } });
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

async function triggerJoinAndFillModal(name = "TestPlayer", contact = "+1 555-0199") {
  fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
  fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/contact number/i), { target: { value: contact } });
  fireEvent.change(screen.getByLabelText(/email address/i), {
    target: { value: "player@gmail.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: /continue to wallet/i }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
  });
  const verify = screen.queryByRole("button", { name: "Verify test Gmail" });
  if (!verify) return;
  fireEvent.click(verify);
}

describe("JoinCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEnsureWallet.mockReset().mockResolvedValue(PLAYER);
    mockedSignAndSubmit.mockReset().mockResolvedValue({ txHash: "TX" });
    mockedUseRouter.mockReturnValue({ refresh: vi.fn() });
    mockJoinFetch();
  });

  it.each(["0", "10000000"])(
    "entry fee %s connects the wallet (address only), then binds Gmail verification to it before preparing",
    async (entryFee) => {
      const requests = mockJoinFetch();
      render(<JoinCard {...baseProps} entryFee={entryFee} />);
      fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
      const proceed = screen.getByRole("button", { name: /continue to wallet/i });
      expect(proceed).toBeDisabled();
      fireEvent.change(screen.getByLabelText(/participant name/i), {
        target: { value: "TestPlayer" },
      });
      fireEvent.change(screen.getByLabelText(/contact number/i), {
        target: { value: "+1 555-0199" },
      });
      fireEvent.change(screen.getByLabelText(/email address/i), {
        target: { value: "player@gmail.com" },
      });
      expect(screen.queryByRole("button", { name: "Verify test Gmail" })).not.toBeInTheDocument();
      fireEvent.click(proceed);
      expect(screen.getByRole("dialog", { name: "Connect Wallet" })).toBeInTheDocument();
      expect(mockedEnsureWallet).not.toHaveBeenCalled();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
      });
      expect(mockedEnsureWallet).toHaveBeenCalledExactlyOnceWith("P", "auto");
      expect(await screen.findByRole("dialog", { name: "Verify Email" })).toBeInTheDocument();
      const verify = screen.getByRole("button", { name: "Verify test Gmail" });
      expect(verify).toHaveAttribute("data-wallet", PLAYER);
      // Connecting alone never prepares or signs a join.
      expect(requests.mock.calls.some(([url]) => String(url).endsWith("/join"))).toBe(false);
      expect(mockedSignAndSubmit).not.toHaveBeenCalled();
      fireEvent.click(verify);
      await waitFor(() => expect(mockedSignAndSubmit).toHaveBeenCalledOnce());
      const joinRequest = requests.mock.calls.find(([url]) => String(url).endsWith("/join"));
      expect(JSON.parse(joinRequest?.[1]?.body as string)).toMatchObject({
        playerAddress: PLAYER,
        emailVerificationToken: "a".repeat(64),
      });
      expect(mockedEnsureWallet).toHaveBeenCalledOnce();
    },
  );

  it("requires re-verification when the wallet changes after Gmail was verified", async () => {
    const requests = mockJoinFetch();
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
    fireEvent.change(screen.getByLabelText(/participant name/i), {
      target: { value: "TestPlayer" },
    });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1 555-0199" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue to wallet/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: "Use a different wallet" }));
    mockedEnsureWallet.mockResolvedValueOnce(OTHER_PLAYER);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    });
    const verify = await screen.findByRole("button", { name: "Verify test Gmail" });
    expect(verify).toHaveAttribute("data-wallet", OTHER_PLAYER);
    fireEvent.click(verify);
    await waitFor(() => expect(mockedSignAndSubmit).toHaveBeenCalledOnce());
    const joinRequest = requests.mock.calls.find(([url]) => String(url).endsWith("/join"));
    expect(JSON.parse(joinRequest?.[1]?.body as string)).toMatchObject({
      playerAddress: OTHER_PLAYER,
    });
  });

  it("goes straight from Gmail verification to the Varial approval, with no extra click", async () => {
    mockJoinFetch();
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
    fireEvent.change(screen.getByLabelText(/participant name/i), { target: { value: "P1" } });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1 555-0199" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue to wallet/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    });
    // What the player will approve is shown before verifying, not on a separate screen.
    expect(await screen.findByText(/Entry fee: 1\.0000000 XLM · Network: /)).toBeInTheDocument();
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
    await waitFor(() => expect(mockedSignAndSubmit).toHaveBeenCalledOnce());
    expect(
      screen.queryByRole("dialog", { name: "Email verified for this wallet" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Continue to tournament entry" }),
    ).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /registration confirmed/i })).toBeVisible();
  });

  it("asks for a fresh verification after a prepare attempt consumed the proof", async () => {
    mockedSignAndSubmit.mockRejectedValueOnce(new Error("Signing cancelled"));
    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Signing cancelled/);
    fireEvent.click(screen.getByRole("button", { name: "Review details and retry" }));
    // The consumed proof is gone: the verify step asks for a new code.
    expect(await screen.findByRole("button", { name: "Verify test Gmail" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Continue to entry approval" }),
    ).not.toBeInTheDocument();
  });

  it("still connects and signs a free entry after verification, recording the wallet address", async () => {
    const requests = mockJoinFetch();
    render(<JoinCard {...baseProps} entryFee="0" />);
    expect(
      screen.getByText(/free entry still requires your wallet address and a signed registration/i),
    ).toBeInTheDocument();
    expect(mockedEnsureWallet).not.toHaveBeenCalled();
    await triggerJoinAndFillModal();
    await waitFor(() => expect(mockedSignAndSubmit).toHaveBeenCalledOnce());
    expect(mockedEnsureWallet).toHaveBeenCalledExactlyOnceWith("P", "auto");
    const joinRequest = requests.mock.calls.find(([url]) => String(url).endsWith("/join"));
    expect(JSON.parse(joinRequest?.[1]?.body as string)).toMatchObject({
      playerAddress: PLAYER,
      email: "player@gmail.com",
      emailVerificationToken: "a".repeat(64),
    });
    expect(
      await screen.findByText("Free entry confirmed. No entry fee was transferred."),
    ).toBeInTheDocument();
  });

  it("uses the phone connection for joining, signing, and re-checking the wallet", async () => {
    render(<JoinCard {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: "Join Tournament" }));
    fireEvent.change(screen.getByLabelText(/participant name/i), {
      target: { value: "TestPlayer" },
    });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1 555-0199" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue to wallet/i }));
    expect(mockedEnsureWallet).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Connect wallet on phone" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: "Verify test Gmail" }));
    await waitFor(() => expect(mockedSignAndSubmit).toHaveBeenCalledOnce());
    expect(mockedEnsureWallet).toHaveBeenCalledExactlyOnceWith("P", "mobile");
    expect(mockedSignAndSubmit.mock.calls[0]?.[5]).toBe("mobile");
    fireEvent.click(screen.getByRole("button", { name: "Re-check Wallet" }));
    await waitFor(() => expect(mockedEnsureWallet).toHaveBeenCalledTimes(2));
    expect(mockedEnsureWallet).toHaveBeenLastCalledWith("P", "mobile");
  });

  it("does not build or sign when wallet connection is cancelled after entering details", async () => {
    mockedEnsureWallet.mockRejectedValueOnce(new Error("Wallet connection cancelled"));
    const requests = mockJoinFetch();
    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();
    expect(await screen.findByRole("alert")).toHaveTextContent(/connection cancelled/);
    // Only the read-only eligibility recheck (#442) ran; nothing was built.
    expect(requests.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/tournaments/t_1/join/eligibility",
    ]);
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog").querySelector('[aria-current="step"]')).toHaveTextContent(
      "Connect wallet",
    );
  });

  it("shows a reused Gmail error without signing or recording a player signup", async () => {
    mockJoinFetch(async () =>
      Response.json(
        {
          ok: false,
          error: {
            code: "EMAIL_ALREADY_JOINED",
            message: "This Gmail address has already been used to join this tournament.",
          },
        },
        { status: 409 },
      ),
    );
    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This Gmail address has already been used to join this tournament.",
    );
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
    expect(trackWalletSignup).not.toHaveBeenCalled();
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

  it("opens the credentials form before requesting a wallet", () => {
    render(<JoinCard {...baseProps} />);
    expect(screen.queryByRole("button", { name: /connect wallet/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
    expect(screen.getByRole("dialog", { name: "Join Tournament" })).toBeInTheDocument();
    expect(screen.getByLabelText(/participant name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue to wallet/i })).toBeDisabled();
    expect(mockedEnsureWallet).not.toHaveBeenCalled();
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
  });

  it("offers public player guidance before wallet authorization or an app login", () => {
    render(<JoinCard {...baseProps} />);

    expect(screen.getByRole("button", { name: "Open player guidelines" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /join tournament/i })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /sign in|log in/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open player guidelines" }));
    expect(screen.getByRole("dialog", { name: "Join a tournament" })).toBeInTheDocument();
    expect(screen.getByText(/public tournament page/i)).toBeInTheDocument();
    expect(screen.getByText(/approve the join transaction/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /read the full guide/i })).toHaveAttribute(
      "href",
      "https://ggg-month2.gitbook.io/ggg-month2-docs/guides/player",
    );
  });

  it("shows truncated address chip after wallet connected", async () => {
    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();
    // GPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERPLAYERP → slice(0,6)=GPLAYE, slice(-5)=AYERP
    await waitFor(() => expect(screen.getByText(/GPLAYE…AYERP/)).toBeInTheDocument());
  });

  it("warns when the connected wallet already joined without building or signing another entry", async () => {
    const requests = mockJoinFetch();
    render(
      <JoinCard
        {...baseProps}
        confirmedParticipants={[{ playerAddress: PLAYER, txHash: "JOIN_TX" }]}
      />,
    );
    await triggerJoinAndFillModal();

    expect(screen.getByRole("dialog", { name: "Wallet already joined" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /This wallet address has already joined this tournament/,
    );
    expect(requests.mock.calls.some(([url]) => String(url).endsWith("/join"))).toBe(false);
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "View registration" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Each wallet can join this tournament only once/,
    );

    expect(
      await screen.findByRole("heading", { name: /registration confirmed/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /join tournament/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/varial transfers the displayed entry fee/i)).not.toBeInTheDocument();

    mockedEnsureWallet.mockResolvedValueOnce(OTHER_PLAYER);
    fireEvent.click(screen.getByRole("button", { name: "Re-check Wallet" }));
    await screen.findByText(/GOTHER…HEROT/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join Tournament" })).toBeEnabled();
  });

  it("shows the same warning when the server detects a duplicate after the page was loaded", async () => {
    mockJoinFetch(async () =>
      Response.json(
        {
          ok: false,
          error: {
            code: "ALREADY_JOINED",
            message: "You are already a participant in this tournament.",
          },
        },
        { status: 409 },
      ),
    );
    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();
    expect(
      await screen.findByRole("dialog", { name: "Wallet already joined" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /This wallet address has already joined this tournament/,
    );
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Review details and retry" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View registration" }));
    expect(screen.queryByRole("button", { name: "Join Tournament" })).not.toBeInTheDocument();
  });

  it("builds + signs + submits join, then refreshes on success", async () => {
    const mockRefresh = vi.fn();
    mockedUseRouter.mockReturnValue({ refresh: mockRefresh });

    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();

    await waitFor(() =>
      expect(mockedSignAndSubmit).toHaveBeenCalledWith(
        "JU",
        "join",
        "/api/tournaments/t_1/submit",
        "P",
        {
          walletAddress: PLAYER,
          email: "player@gmail.com",
          username: "TestPlayer",
          contactNumber: "+1 555-0199",
        },
        "auto",
        expect.any(Function),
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
    await triggerJoinAndFillModal("ShadowSniper", "+1-555-987-6543");

    await waitFor(() =>
      expect(mockFetch.mock.calls.some(([url]) => url === "/api/tournaments/t_1/join")).toBe(true),
    );
    const [url, init] = mockFetch.mock.calls.find(
      ([request, requestInit]) =>
        request === "/api/tournaments/t_1/join" && requestInit?.method === "POST",
    ) as unknown as [string, RequestInit];
    expect(url).toBe("/api/tournaments/t_1/join");
    expect(JSON.parse(init.body as string)).toEqual({
      playerAddress: PLAYER,
      name: "ShadowSniper",
      contactNumber: "+1-555-987-6543",
      email: "player@gmail.com",
      emailVerificationToken: "a".repeat(64),
    });
  });

  it("shows error and no refresh when { ok: false } from /join", async () => {
    const mockRefresh = vi.fn();
    mockedUseRouter.mockReturnValue({ refresh: mockRefresh });

    mockJoinFetch(async () =>
      Response.json({ ok: false, error: "Tournament is full" }, { status: 409 }),
    );

    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();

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
    await triggerJoinAndFillModal();

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "You are already a participant in this tournament.",
      ),
    );
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
  });

  it("reopens progress while preparation is pending without starting a duplicate join", async () => {
    let resolveFetch!: (value: Response | PromiseLike<Response>) => void;
    mockJoinFetch(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();

    fireEvent.click(screen.getByRole("button", { name: "Hide progress" }));
    const progress = screen.getByRole("button", { name: "View join progress" });
    expect(progress).toBeEnabled();
    fireEvent.click(progress);
    expect(screen.getByRole("dialog", { name: "Preparing tournament entry" })).toBeInTheDocument();
    expect(mockedEnsureWallet).toHaveBeenCalledOnce();

    // Wait until the transaction builder is reached before resolving its request.
    await waitFor(() => expect(resolveFetch).toBeTypeOf("function"));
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
    await triggerJoinAndFillModal();

    expect(await screen.findByText(/submitted and awaiting confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view submitted transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_PENDING",
    );
    fireEvent.click(screen.getByRole("button", { name: "Hide progress" }));
    fireEvent.click(screen.getByRole("button", { name: "View join status" }));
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
    await triggerJoinAndFillModal();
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
    await triggerJoinAndFillModal();

    expect(await screen.findByText(/submitted and awaiting confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view submitted transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_PENDING",
    );
    expect(mockedSignAndSubmit).not.toHaveBeenCalled();
  });

  it("does not leak a confirmed transaction across wallet changes", async () => {
    render(<JoinCard {...baseProps} />);
    await triggerJoinAndFillModal();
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
    await triggerJoinAndFillModal();

    expect(await screen.findByRole("alert")).toHaveTextContent(/transaction failed on-chain/i);
    expect(screen.getByRole("link", { name: /view failed transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_FAILED",
    );
    expect(
      screen.queryByRole("heading", { name: /registration confirmed/i }),
    ).not.toBeInTheDocument();
  });

  describe("join-time eligibility recheck (#442)", () => {
    function eligibilityFetch(
      eligibility: Record<string, unknown>,
      joinHandler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = async () =>
        joinBuildResponse(),
    ) {
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith("/api/participations?"))
          return Response.json({ ok: true, data: { items: [], pendingJoinSubmissions: [] } });
        if (url === "/api/tournaments/t_1/join/eligibility")
          return Response.json({ ok: true, data: eligibility });
        return joinHandler(input, init);
      });
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    }
    const joinPosts = (fetchMock: ReturnType<typeof vi.fn>) =>
      fetchMock.mock.calls.filter(([url]) => String(url) === "/api/tournaments/t_1/join");

    it("closes registration when the tournament filled after the page loaded", async () => {
      const refresh = vi.fn();
      mockedUseRouter.mockReturnValue({ refresh });
      const fetchMock = eligibilityFetch({
        eligible: false,
        reason: "FULL",
        message: "Registration closed: this tournament is full.",
      });
      render(<JoinCard {...baseProps} />);
      fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
      expect(await screen.findByRole("heading", { name: "Registration closed" })).toBeVisible();
      expect(screen.getAllByText(/this tournament is full/i).length).toBeGreaterThan(0);
      expect(screen.queryByLabelText(/participant name/i)).not.toBeInTheDocument();
      expect(refresh).toHaveBeenCalled();
      expect(joinPosts(fetchMock)).toHaveLength(0);
      expect(mockedEnsureWallet).not.toHaveBeenCalled();
      expect(mockedSignAndSubmit).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.getByRole("button", { name: "Registration closed" })).toBeDisabled();
    });

    it("closes registration at once, without a request, when the deadline has passed", async () => {
      const fetchMock = eligibilityFetch({ eligible: true });
      render(<JoinCard {...baseProps} settlementDeadline={Math.floor(Date.now() / 1000) - 60} />);
      fireEvent.click(screen.getByRole("button", { name: /join tournament/i }));
      expect(await screen.findByRole("heading", { name: "Registration closed" })).toBeVisible();
      expect(screen.getAllByText(/settlement deadline has passed/i).length).toBeGreaterThan(0);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("blocks a stale join reported by the prepare step before the wallet signs", async () => {
      const fetchMock = eligibilityFetch({ eligible: true }, async () =>
        Response.json(
          {
            ok: false,
            error: {
              code: "JOIN_INELIGIBLE",
              message: "This tournament was cancelled and no longer accepts entries.",
            },
          },
          { status: 409 },
        ),
      );
      render(<JoinCard {...baseProps} />);
      await triggerJoinAndFillModal();
      expect(await screen.findByRole("heading", { name: "Registration closed" })).toBeVisible();
      expect(screen.getByRole("alert")).toHaveTextContent(/was cancelled/);
      expect(joinPosts(fetchMock)).toHaveLength(1);
      expect(mockedSignAndSubmit).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("heading", { name: /registration confirmed/i }),
      ).not.toBeInTheDocument();
    });

    it("shows a stale join refused at submit as closed, not confirmed", async () => {
      eligibilityFetch({ eligible: true });
      mockedSignAndSubmit.mockRejectedValueOnce(
        new SubmissionError("Registration closed: this tournament is full.", {
          code: "JOIN_INELIGIBLE",
        }),
      );
      render(<JoinCard {...baseProps} />);
      await triggerJoinAndFillModal();
      expect(await screen.findByRole("heading", { name: "Registration closed" })).toBeVisible();
      expect(
        screen.queryByRole("heading", { name: /registration confirmed/i }),
      ).not.toBeInTheDocument();
    });

    it("shows a wrong-network refusal as an error without confirming registration", async () => {
      eligibilityFetch({ eligible: true });
      mockedSignAndSubmit.mockRejectedValueOnce(
        new SubmissionError("Wrong network. Switch Varial to Testnet, then try again.", {
          code: "NETWORK_MISMATCH",
          retryable: false,
        }),
      );
      render(<JoinCard {...baseProps} />);
      await triggerJoinAndFillModal();
      expect(await screen.findByRole("alert")).toHaveTextContent(/wrong network/i);
      expect(screen.getByRole("heading", { name: "Entry not completed" })).toBeVisible();
      expect(
        screen.queryByRole("heading", { name: /registration confirmed/i }),
      ).not.toBeInTheDocument();
    });

    it("keeps joining when the recheck itself is unavailable (the server rechecks)", async () => {
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("/api/participations?"))
          return Response.json({ ok: true, data: { items: [], pendingJoinSubmissions: [] } });
        if (url.endsWith("/join/eligibility")) throw new TypeError("Failed to fetch");
        return joinBuildResponse();
      });
      vi.stubGlobal("fetch", fetchMock);
      render(<JoinCard {...baseProps} />);
      await triggerJoinAndFillModal();
      await waitFor(() => expect(mockedSignAndSubmit).toHaveBeenCalled());
    });
  });
});
