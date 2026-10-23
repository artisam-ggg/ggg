import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/wallet", () => ({
  ensureWallet: vi.fn(async () => "GREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFRE"),
  signAndSubmit: vi.fn(async () => ({ txHash: "FTX", status: "FINISHED" })),
  SubmissionError: class SubmissionError extends Error {
    details: { txHash?: string; retryable?: boolean };

    constructor(message: string, details: { txHash?: string; retryable?: boolean }) {
      super(message);
      this.name = "SubmissionError";
      this.details = details;
    }
  },
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { SettlementConsole } from "./SettlementConsole";
import { signAndSubmit, SubmissionError } from "@/lib/wallet";

const REF = "GREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFREFRE";

// Valid 56-char Stellar G-addresses (padded to correct length)
const ADDR_A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const ADDR_B = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBGV3";
const ADDR_C = "GCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCMXS";

const players = [
  { playerAddr: ADDR_A, joinedAt: "" },
  { playerAddr: ADDR_B, joinedAt: "" },
  { playerAddr: ADDR_C, joinedAt: "" },
];

function dropOnto(slotTestId: string, addr: string) {
  const slot = screen.getByTestId(slotTestId);
  const dt = {
    getData: () => addr,
    setData: () => {},
    dropEffect: "",
  } as unknown as DataTransfer;
  fireEvent.drop(slot, { dataTransfer: dt });
}

async function prepareFinalization() {
  fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
  await screen.findByText(/GREFRE…REFRE/i);
  dropOnto("slot-1", ADDR_A);
  dropOnto("slot-2", ADDR_B);
  dropOnto("slot-3", ADDR_C);
}

describe("SettlementConsole", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    push.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("draws distinct winners and reviews them without broadcasting", async () => {
    const request = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({ ok: true, data: { unsignedXdr: "FU", network: "testnet" } }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", request);
    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
        pool="10000000"
      />,
    );
    const draw = screen.getByRole("button", { name: /randomly select winners/i });
    expect(draw).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);
    fireEvent.click(draw);
    expect(request).not.toHaveBeenCalled();
    expect(signAndSubmit).not.toHaveBeenCalled();
    await screen.findByText(/randomly selected winners/i, {}, { timeout: 3_000 });
    fireEvent.click(draw);
    expect(screen.getByRole("button", { name: /replace current selection/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /keep current selection/i }));
    fireEvent.click(screen.getByRole("button", { name: /finalize payouts/i }));
    expect(screen.getByRole("heading", { name: /review settlement/i })).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
    for (const p of players) expect(screen.getByText(new RegExp(p.playerAddr))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));
    await waitFor(() => expect(signAndSubmit).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
    expect(new Set(body.winners)).toEqual(new Set(players.map((p) => p.playerAddr)));
  });

  it.each([1, 4, 10])("reveals all %i organizer-defined ranks simultaneously", async (count) => {
    const participants = Array.from({ length: count }, (_, i) => ({
      playerAddr: `G${String(i).padStart(55, "A")}`,
      name: `Player ${i + 1}`,
      joinedAt: "",
    }));
    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={participants}
        distributionBps={Array.from({ length: count }, () => 10_000 / count)}
        passphrase="P"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /randomly select winners/i }));

    const ranks = screen.getByLabelText("Payout ranks");
    expect(ranks).toHaveAttribute("aria-busy", "true");
    expect(within(ranks).getAllByRole("group", { name: /revealing winner/i })).toHaveLength(count);
    expect(screen.getByRole("button", { name: /revealing winners/i })).toBeDisabled();
    const finalize = screen.getByRole("button", { name: /finalize payouts/i });
    expect(finalize).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: /assign/i })) {
      expect(button).toBeDisabled();
    }
    expect(within(ranks).queryByText("Player 1")).not.toBeInTheDocument();
    const initialText = ranks.textContent;
    act(() => vi.advanceTimersByTime(900));
    expect(ranks.textContent).not.toBe(initialText);
    expect(ranks).toHaveAttribute("aria-busy", "true");
    act(() => vi.advanceTimersByTime(899));
    expect(within(ranks).getAllByRole("group", { name: /revealing winner/i })).toHaveLength(count);
    act(() => vi.advanceTimersByTime(1));

    expect(ranks).toHaveAttribute("aria-busy", "false");
    expect(within(ranks).getAllByRole("group", { name: /assigned/i })).toHaveLength(count);
    for (const participant of participants) {
      expect(within(ranks).getByText(participant.name)).toBeInTheDocument();
    }
    expect(finalize).toBeEnabled();
  });

  it("honors reduced motion by showing the selected winners without scrambling", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);
    fireEvent.click(screen.getByRole("button", { name: /randomly select winners/i }));
    expect(screen.queryByText(/revealing all/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /finalize payouts/i })).toBeEnabled();
    expect(screen.getByText(/randomly selected winners/i)).toBeInTheDocument();
  });

  it("disables drawing with insufficient participants or an expired deadline", async () => {
    const { rerender } = render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players.slice(0, 2)}
        passphrase="P"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);
    expect(screen.getByRole("button", { name: /randomly select winners/i })).toBeDisabled();
    expect(screen.getByText(/need at least 3/i)).toBeInTheDocument();
    rerender(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
        settlementDeadline={1}
      />,
    );
    expect(screen.getByRole("button", { name: /randomly select winners/i })).toBeDisabled();
    expect(screen.getByText(/settlement deadline has passed/i)).toBeInTheDocument();
  });

  it("links Back to the tournament detail page", () => {
    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/tournaments/t_1");
    expect(screen.getByRole("heading", { level: 2, name: "Candidates" })).toHaveClass(
      "text-lg",
      "font-semibold",
    );
    expect(screen.getByText(/finalizing distributes the escrow pool/i)).toHaveTextContent(
      /cannot access your private key or sign for you/i,
    );
  });

  it("assigns three distinct winners then finalizes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ ok: true, data: { unsignedXdr: "FU", network: "testnet" } }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    // Connect wallet
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);

    // Assign players via keyboard buttons (a11y path).
    // There are 3 players × 3 rank buttons = 9 total initially.
    // After assigning player[0] to 1st, player[0] becomes "used" (buttons hidden).
    // After assigning player[1] to 2nd, player[1] becomes "used" (buttons hidden).
    // Only player[2]'s buttons remain, so assign3Buttons has index [0] only.
    const assign1Buttons = screen.getAllByRole("button", { name: /assign 1st/i });
    fireEvent.click(assign1Buttons[0]!); // assign player[0] → 1st
    const assign2Buttons = screen.getAllByRole("button", { name: /assign 2nd/i });
    fireEvent.click(assign2Buttons[0]!); // assign player[1] → 2nd (player[0] now hidden)
    const assign3Buttons = screen.getAllByRole("button", { name: /assign 3rd/i });
    fireEvent.click(assign3Buttons[0]!); // assign player[2] → 3rd (only player[2] remains)

    // Finalize button should now be enabled
    const finalizeBtn = screen.getByRole("button", { name: /finalize payouts/i });
    expect(finalizeBtn).not.toBeDisabled();

    fireEvent.click(finalizeBtn);
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));

    await waitFor(() =>
      expect(signAndSubmit).toHaveBeenCalledWith(
        "FU",
        "finalize",
        "/api/tournaments/t_1/submit",
        "P",
      ),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tournaments/t_1"));
  });

  it("disables finalize until all three slots are filled (filled+distinct guard, not wallet guard)", async () => {
    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    // First: connect the referee wallet so isReferee becomes true.
    // This rules out the wallet guard as the reason finalize is disabled.
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);

    const finalizeBtn = screen.getByRole("button", { name: /finalize payouts/i });

    // 0 slots filled — disabled because slots are not filled (isReferee is true)
    expect(finalizeBtn).toBeDisabled();

    // 1 slot filled — still disabled
    const assign1Buttons = screen.getAllByRole("button", { name: /assign 1st/i });
    fireEvent.click(assign1Buttons[0]!); // assign player[0] → 1st
    expect(finalizeBtn).toBeDisabled();

    // 2 slots filled — still disabled
    const assign2Buttons = screen.getAllByRole("button", { name: /assign 2nd/i });
    fireEvent.click(assign2Buttons[0]!); // assign player[1] → 2nd
    expect(finalizeBtn).toBeDisabled();

    // 3rd distinct slot filled — now enabled
    const assign3Buttons = screen.getAllByRole("button", { name: /assign 3rd/i });
    fireEvent.click(assign3Buttons[0]!); // assign player[2] → 3rd
    expect(finalizeBtn).not.toBeDisabled();
  });

  it("POSTs with x-wallet-address header and ordered winners", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ ok: true, data: { unsignedXdr: "FU", network: "testnet" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);

    // Assign via drop (native DnD path)
    dropOnto("slot-1", ADDR_A);
    dropOnto("slot-2", ADDR_B);
    dropOnto("slot-3", ADDR_C);

    fireEvent.click(screen.getByRole("button", { name: /finalize payouts/i }));
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tournaments/t_1/finalize");
    // Header contract: x-wallet-address = connected referee G-address
    const headers = init.headers as Record<string, string>;
    expect(headers["x-wallet-address"]).toBe(REF);
    expect(JSON.parse(init.body as string)).toEqual({ winners: [ADDR_A, ADDR_B, ADDR_C] });
  });

  it("shows error and does NOT redirect on {ok:false} (e.g. 403)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: false,
              error: { code: "FORBIDDEN", message: "Only the referee can finalize" },
            }),
            {
              status: 403,
              headers: { "content-type": "application/json" },
            },
          ),
      ),
    );

    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);

    dropOnto("slot-1", ADDR_A);
    dropOnto("slot-2", ADDR_B);
    dropOnto("slot-3", ADDR_C);

    fireEvent.click(screen.getByRole("button", { name: /finalize payouts/i }));
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Only the referee can finalize"),
    );
    expect(push).not.toHaveBeenCalled();
    expect(signAndSubmit).not.toHaveBeenCalled();
  });

  it("keeps finalize disabled if same player assigned to two slots (non-distinct)", async () => {
    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);

    // Assign same player to slots 1 and 2 (de-dupe moves them)
    dropOnto("slot-1", ADDR_A);
    dropOnto("slot-2", ADDR_A); // same addr — de-dupe clears slot-1, sets slot-2
    // Slot-1 is now empty, slot-2 has ADDR_A → only 1/3 filled

    expect(screen.getByRole("button", { name: /finalize payouts/i })).toBeDisabled();
  });

  it("modal is visible while signing/submitting", async () => {
    let resolveFetch!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );

    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByText(/GREFRE…REFRE/i);

    dropOnto("slot-1", ADDR_A);
    dropOnto("slot-2", ADDR_B);
    dropOnto("slot-3", ADDR_C);

    fireEvent.click(screen.getByRole("button", { name: /finalize payouts/i }));
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));

    // Modal should appear while fetch is in-flight
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());

    // Resolve to clean up
    resolveFetch(
      new Response(JSON.stringify({ ok: false, error: "cancelled" }), {
        status: 409,
        headers: { "content-type": "application/json" },
      }),
    );
  });

  it("keeps finalization pending and prevents a duplicate submission", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Promise.resolve(
          new Response(
            JSON.stringify({ ok: true, data: { unsignedXdr: "FU", network: "testnet" } }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      ),
    );
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new SubmissionError("Confirmation delayed", {
        code: "SUBMIT_UNKNOWN",
        txHash: "FTX_PENDING",
        retryable: true,
      }),
    );

    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );
    await prepareFinalization();
    const finalize = screen.getByRole("button", { name: /finalize payouts/i });
    fireEvent.click(finalize);
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));

    expect(await screen.findByText(/do not resubmit/i)).toBeInTheDocument();
    expect(finalize).toBeDisabled();
    fireEvent.click(finalize);
    expect(signAndSubmit).toHaveBeenCalledTimes(1);
  });

  it("redirects after a pending finalization is confirmed", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, data: { unsignedXdr: "FU", network: "testnet" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: { status: "FINISHED" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", mockFetch);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new SubmissionError("Confirmation delayed", {
        code: "SUBMIT_UNKNOWN",
        txHash: "FTX_PENDING",
        retryable: true,
      }),
    );

    render(
      <SettlementConsole
        tournamentId="t_1"
        refereeAddr={REF}
        participants={players}
        passphrase="P"
      />,
    );
    await prepareFinalization();
    fireEvent.click(screen.getByRole("button", { name: /finalize payouts/i }));
    fireEvent.click(screen.getByRole("button", { name: /sign reviewed payouts/i }));
    fireEvent.click(await screen.findByRole("button", { name: /check settlement status/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/tournaments/t_1"));
  });
});
