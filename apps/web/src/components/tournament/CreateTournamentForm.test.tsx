import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
vi.mock("@/lib/wallet-signup", () => ({ trackWalletSignup: vi.fn() }));
// The panel reads the Freighter extension; it has its own tests.
vi.mock("./TestnetReadinessPanel", () => ({ TestnetReadinessPanel: () => null }));

// Valid Stellar public keys (56 chars, real base32-encoded Ed25519)
const MOCK_ORGANIZER = "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB";
const REF = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";

// Mock wallet module BEFORE importing the component
vi.mock("@/lib/wallet", () => ({
  ensureWallet: vi.fn(async () => MOCK_ORGANIZER),
  signAndSubmit: vi.fn(async () => ({ txHash: "TX123", contractId: "C1", status: "ACTIVE" })),
  SubmissionError: class SubmissionError extends Error {
    details: { code?: string; txHash?: string; retryable?: boolean };

    constructor(message: string, details: { code?: string; txHash?: string; retryable?: boolean }) {
      super(message);
      this.name = "SubmissionError";
      this.details = details;
    }
  },
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { CreateTournamentForm } from "./CreateTournamentForm";

// Real @stellar/freighter-api requests leave a 2 s timer that reads `window`;
// if it fires after jsdom is torn down, CI reports "window is not defined".
// No test in this file may reach the browser extension API.
let freighterRequests = 0;
beforeAll(() => {
  const original = window.postMessage.bind(window);
  vi.spyOn(window, "postMessage").mockImplementation(((message: unknown, ...rest: unknown[]) => {
    if ((message as { source?: string } | null)?.source === "FREIGHTER_EXTERNAL_MSG_REQUEST") {
      freighterRequests += 1;
    }
    return (original as (...args: unknown[]) => void)(message, ...rest);
  }) as typeof window.postMessage);
});
afterAll(() => {
  expect(freighterRequests, "real Freighter extension requests").toBe(0);
});
import { ensureWallet, signAndSubmit, SubmissionError } from "@/lib/wallet";

function fillSettlementDeadline() {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  fireEvent.change(screen.getByLabelText(/settlement deadline/i), {
    target: { value: tomorrow },
  });
}

async function fillValidTournament() {
  fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
  fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
  fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
  fillSettlementDeadline();
  fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
  await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
}

async function expectCreationSuccess(tournamentId: string) {
  const heading = await screen.findByRole("heading", { name: /your escrow is live/i });
  expect(heading.closest("section")).toHaveClass("rounded-xl");
  const publicLink = screen.getByRole("link", { name: /view public tournament/i });
  expect(publicLink).toHaveAttribute("href", `/tournaments/${tournamentId}`);
  expect(publicLink).toHaveClass("bg-primary", "text-on-primary");
  expect(screen.getByText(/confirm the referee has the correct wallet/i)).toBeInTheDocument();
  expect(screen.getByText(/monitor confirmed entrants/i)).toBeInTheDocument();
  expect(screen.getByText(/ask the referee to settle/i)).toBeInTheDocument();
}

describe("CreateTournamentForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (ensureWallet as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_ORGANIZER);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockResolvedValue({
      txHash: "TX123",
      contractId: "C1",
      status: "ACTIVE",
    });
    push.mockReset();
  });

  it("restores public draft fields without persisting organizer or referee wallets", async () => {
    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Saved Cup",
        gameTitle: "SF6",
        entryFee: "1.5",
        asset: "USDC",
        refereeAddress: REF,
        settlementDeadline: "2026-10-01T12:00",
        splits: [50, 30, 20],
        organizerAddress: MOCK_ORGANIZER,
      }),
    );
    render(<CreateTournamentForm expectedPassphrase="P" />);

    expect(await screen.findByDisplayValue("Saved Cup")).toBeInTheDocument();
    expect(screen.getByDisplayValue("SF6")).toBeInTheDocument();
    expect(screen.getByDisplayValue("1.5")).toBeInTheDocument();
    expect(screen.getByDisplayValue("USDC")).toBeInTheDocument();
    expect(screen.getByLabelText(/referee/i)).toHaveValue("");
    expect(screen.getByDisplayValue("50")).toBeInTheDocument();
    expect(screen.getByText(/5000 \/ 3000 \/ 2000 bps/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/payout calculation/i)).toHaveValue("custom");
    await waitFor(() => {
      const stored = localStorage.getItem("ggg:tournament-create-draft");
      expect(stored).not.toContain(MOCK_ORGANIZER);
      expect(stored).not.toContain(REF);
    });
    const privacyNotice = screen.getByText(/draft restored/i).closest("div");
    expect(privacyNotice).not.toHaveAttribute("role", "status");
    expect(privacyNotice).toHaveTextContent(/wallets, cover images, and secrets are never stored/i);
    expect(within(privacyNotice!).getByText(/draft restored/i)).toHaveClass(
      "text-xs",
      "text-on-surface-variant",
    );
  });

  it("does not create a recoverable draft for a referee wallet alone", async () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);

    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });

    await waitFor(() => expect(localStorage.getItem("ggg:tournament-create-draft")).toBeNull());
    expect(screen.queryByRole("button", { name: /clear draft/i })).not.toBeInTheDocument();
  });

  it("restores a descending mode draft without recalculating it", async () => {
    const firstRender = render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), {
      target: { value: "Rounded Cup" },
    });
    fireEvent.change(screen.getByLabelText(/payout calculation/i), {
      target: { value: "descending" },
    });
    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));
    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));

    await waitFor(() => {
      const stored = localStorage.getItem("ggg:tournament-create-draft");
      expect(stored).toContain('"splits":[50,20,15,10,5]');
      expect(stored).toContain('"distributionMode":"descending"');
    });
    firstRender.unmount();

    render(<CreateTournamentForm expectedPassphrase="P" />);

    expect(await screen.findByDisplayValue("Rounded Cup")).toBeInTheDocument();
    expect(screen.getByLabelText(/payout calculation/i)).toHaveValue("descending");
    expect(screen.getByText(/5000 \/ 2000 \/ 1500 \/ 1000 \/ 500 bps/i)).toBeInTheDocument();
  });

  it("restores an in-progress manual split without losing the rest of the draft", async () => {
    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Work in progress",
        gameTitle: "SF6",
        entryFee: "1",
        asset: "XLM",
        refereeAddress: REF,
        settlementDeadline: "2026-10-01T12:00",
        splits: [50, 20, 20],
      }),
    );

    render(<CreateTournamentForm expectedPassphrase="P" />);

    expect(await screen.findByDisplayValue("Work in progress")).toBeInTheDocument();
    expect(screen.getByText(/must sum to 100/i)).toBeInTheDocument();
  });

  it("restores a preloaded draft during hydration without deleting it", async () => {
    const draft = {
      name: "Hydrated Cup",
      gameTitle: "SF6",
      entryFee: "1.5",
      asset: "USDC",
      refereeAddress: REF,
      settlementDeadline: "2026-10-01T12:00",
      splits: [50, 30, 20],
    };
    const container = document.createElement("div");
    container.innerHTML = renderToString(<CreateTournamentForm expectedPassphrase="P" />);
    document.body.appendChild(container);
    localStorage.setItem("ggg:tournament-create-draft", JSON.stringify(draft));
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <CreateTournamentForm expectedPassphrase="P" />);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    try {
      expect(container.querySelector("#name")).toHaveValue("Hydrated Cup");
      expect(localStorage.getItem("ggg:tournament-create-draft")).toContain("Hydrated Cup");
    } finally {
      await act(async () => root?.unmount());
      container.remove();
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    }
  });

  it("ignores malformed browser storage", () => {
    localStorage.setItem("ggg:tournament-create-draft", "not-json");

    render(<CreateTournamentForm expectedPassphrase="P" />);

    expect(screen.getByLabelText(/tournament name/i)).toHaveValue("");
  });

  it("clears the saved draft and form values on request", async () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(screen.queryByRole("button", { name: /clear draft/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Saved Cup" } });
    await waitFor(() =>
      expect(localStorage.getItem("ggg:tournament-create-draft")).toContain("Saved Cup"),
    );

    fireEvent.click(screen.getByRole("button", { name: /clear draft/i }));

    expect(screen.getByLabelText(/tournament name/i)).toHaveValue("");
    expect(localStorage.getItem("ggg:tournament-create-draft")).toBeNull();
  });

  it("keeps the connected wallet and cover upload after a storage event", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: { uploadUrl: "https://s3.example.com/presigned", key: "covers/img.png" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", mockFetch);
    render(<CreateTournamentForm expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await screen.findByLabelText(`Wallet ${MOCK_ORGANIZER}`);
    fireEvent.change(screen.getByLabelText(/cover image/i), {
      target: { files: [new File(["img"], "cover.png", { type: "image/png" })] },
    });
    await screen.findByText("Cover uploaded and ready.");

    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Other tab",
        gameTitle: "",
        entryFee: "",
        asset: "XLM",
        refereeAddress: "",
        settlementDeadline: "",
        splits: [60, 30, 10],
      }),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: "ggg:tournament-create-draft" }));

    expect(screen.getByLabelText(`Wallet ${MOCK_ORGANIZER}`)).toBeInTheDocument();
    expect(screen.getByText("Cover uploaded and ready.")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("keeps the deploy phase after a storage event", async () => {
    const mockFetch = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", mockFetch);
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await screen.findByRole("dialog");

    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Other tab",
        gameTitle: "",
        entryFee: "",
        asset: "XLM",
        refereeAddress: "",
        settlementDeadline: "",
        splits: [60, 30, 10],
      }),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: "ggg:tournament-create-draft" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("renders all required fields", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(screen.getByLabelText(/tournament name/i)).toBeInTheDocument();
    expect(screen.getByText("Tournament Name", { selector: "label" })).toHaveClass(
      "text-sm",
      "font-medium",
    );
    expect(screen.getByText("Tournament Name", { selector: "label" })).not.toHaveClass(
      "label-caps",
    );
    expect(screen.getByLabelText(/game title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/entry fee/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/referee/i)).toBeInTheDocument();
    expect(screen.getByText(/stored on-chain as utc/i)).toHaveClass("text-xs");
    expect(screen.getByLabelText(/settlement deadline/i)).toBeInTheDocument();
  });

  it("previews the public tournament details before deployment", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), {
      target: { value: "Preview Cup" },
    });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fireEvent.change(screen.getByLabelText(/settlement deadline/i), {
      target: { value: "2026-10-01T12:00" },
    });

    const preview = screen.getByRole("region", { name: /public tournament preview/i });
    expect(within(preview).getByText("Preview Cup")).toBeInTheDocument();
    expect(within(preview).getByText("SF6")).toBeInTheDocument();
    expect(within(preview).getByText("2.5 XLM")).toBeInTheDocument();
    expect(within(preview).getByText("2026-10-01 12:00 local time")).toBeInTheDocument();
    expect(within(preview).getByText(REF)).toBeInTheDocument();
    expect(within(preview).getByText("#1 60% · #2 20% · #3 20%")).toBeInTheDocument();
    expect(within(preview).getByText(/default tournament cover/i)).toBeInTheDocument();
  });

  it("keeps organizer safety guidance, validation, wallet access, and the role guide discoverable", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);

    expect(screen.getByLabelText(/settlement deadline \(your local time\)/i)).toHaveAttribute(
      "aria-describedby",
      "settlement-deadline-help",
    );
    expect(screen.getByText(/stored on-chain as UTC/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /connect wallet/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /deploy soroban contract/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Open organizer guidelines" }));
    expect(screen.getByRole("dialog", { name: "Create a tournament" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /read the full guide/i })).toHaveAttribute(
      "href",
      "https://ggg-month2.gitbook.io/ggg-month2-docs/guides/organizer",
    );
  });

  it("shows the equal-remainder mode and split by default", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    const calculation = screen.getByLabelText(/payout calculation/i);
    expect(calculation).toHaveValue("equal");
    expect(calculation.parentElement).toHaveClass("w-full");
    expect(calculation.parentElement).not.toHaveClass("max-w-[24rem]");
    expect(
      screen.getByText(/editing a calculated rank switches the payout to custom/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/6000 \/ 2000 \/ 2000 bps/i)).toBeInTheDocument();
  });

  it("applies every payout preset without changing other submitted fields", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_preset", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    render(<CreateTournamentForm expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: "Winner takes all" }));
    expect(screen.getByText("10000 bps")).toBeInTheDocument();
    expect(screen.queryByLabelText(/2nd %/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Top 3" }));
    expect(screen.getByText("6000 / 2000 / 2000 bps")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Top 4" }));
    expect(screen.getByText("5000 / 1667 / 1667 / 1666 bps")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Top 8" }));
    expect(
      screen.getByText("3000 / 1000 / 1000 / 1000 / 1000 / 1000 / 1000 / 1000 bps"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Rank 8 %")).toHaveValue(10);
    expect(screen.getByText(/stored on-chain as UTC/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /deploy soroban contract/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Top 4" }));
    await fillValidTournament();
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() => expect(signAndSubmit).toHaveBeenCalled());
    const tournamentCall = mockFetch.mock.calls.find(([url]) => url === "/api/tournaments");
    const body = JSON.parse((tournamentCall![1] as RequestInit).body as string);
    expect(body).toMatchObject({
      name: "Cup",
      gameTitle: "SF6",
      entryFee: "10000000",
      asset: "XLM",
      refereeAddress: REF,
      organizerAddress: MOCK_ORGANIZER,
      distributionBps: [5000, 1667, 1667, 1666],
    });
    expect(body.settlementDeadline).toBeGreaterThan(Math.floor(Date.now() / 1000));
    vi.unstubAllGlobals();
  });

  it("applies payout presets in descending mode", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/payout calculation/i), {
      target: { value: "descending" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Top 4" }));

    expect(screen.getByText("5000 / 2501 / 1666 / 833 bps")).toBeInTheDocument();
    expect(screen.getByLabelText(/payout calculation/i)).toHaveValue("descending");
  });

  it("renders accessible payout-rank buttons and enforces the 1–10 rank limits", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    const add = screen.getByRole("button", { name: "Add payout rank" });
    const remove = screen.getByRole("button", { name: "Remove last rank" });

    expect(add).toHaveAttribute("data-variant", "default");
    expect(remove).toHaveAttribute("data-variant", "outline");
    expect(add.parentElement).toHaveClass("grid", "sm:grid-cols-2");
    expect(add).toHaveClass("h-11", "w-full");
    expect(remove).toHaveClass("h-11", "w-full");
    expect(add.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(remove.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    add.focus();
    expect(add).toHaveFocus();

    for (let rank = 4; rank <= 10; rank += 1) fireEvent.click(add);
    expect(screen.getByLabelText("Rank 10 %")).toBeInTheDocument();
    expect(add).toBeDisabled();

    for (let rank = 10; rank > 1; rank -= 1) fireEvent.click(remove);
    expect(screen.queryByLabelText(/2nd %/i)).not.toBeInTheDocument();
    expect(remove).toBeDisabled();
    expect(add).toBeEnabled();
  });

  it("accepts hundredth-percent splits and preserves exact basis points", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "33.34" } });
    fireEvent.change(screen.getByLabelText(/2nd %/i), { target: { value: "33.33" } });
    fireEvent.change(screen.getByLabelText(/3rd %/i), { target: { value: "33.33" } });
    expect(screen.getByText(/3334 \/ 3333 \/ 3333 bps/i)).toBeInTheDocument();
    expect(screen.queryByText(/must sum to 100/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/3rd %/i), { target: { value: "33.333" } });
    expect(screen.getByText(/hundredths of a percent/i)).toBeInTheDocument();
  });

  it("recalculates later ranks immediately when first place changes", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);

    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "50" } });

    expect(screen.getByLabelText(/2nd %/i)).toHaveValue(25);
    expect(screen.getByLabelText(/3rd %/i)).toHaveValue(25);
    expect(screen.getByText(/5000 \/ 2500 \/ 2500 bps/i)).toBeInTheDocument();
  });

  it("recalculates with deterministic rounding when the rank count changes", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "50" } });

    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));

    expect(screen.getByLabelText(/2nd %/i)).toHaveValue(16.67);
    expect(screen.getByLabelText(/3rd %/i)).toHaveValue(16.67);
    expect(screen.getByLabelText(/rank 4 %/i)).toHaveValue(16.66);
    expect(screen.getByText(/5000 \/ 1667 \/ 1667 \/ 1666 bps/i)).toBeInTheDocument();
  });

  it("recalculates all lower ranks in descending mode", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/payout calculation/i), {
      target: { value: "descending" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));
    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));

    expect(screen.getByText(/6000 \/ 1600 \/ 1200 \/ 800 \/ 400 bps/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "50" } });
    expect(screen.getByText(/5000 \/ 2000 \/ 1500 \/ 1000 \/ 500 bps/i)).toBeInTheDocument();
  });

  it("rejects a descending first-place share below second place", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/payout calculation/i), {
      target: { value: "descending" },
    });

    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "1" } });

    expect(screen.getByText(/at least as large as second place/i)).toBeInTheDocument();
  });

  it("switches to Custom when a calculated lower rank is edited", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/payout calculation/i), {
      target: { value: "descending" },
    });

    fireEvent.change(screen.getByLabelText(/2nd %/i), { target: { value: "30" } });
    expect(screen.getByLabelText(/payout calculation/i)).toHaveValue("custom");

    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "55" } });
    expect(screen.getByLabelText(/2nd %/i)).toHaveValue(30);
  });

  it("fixes one winner at 100% and starts two winners with positive equal shares", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    const remove = screen.getByRole("button", { name: /remove last rank/i });

    fireEvent.click(remove);
    fireEvent.click(remove);

    expect(screen.getByLabelText(/1st %/i)).toHaveValue(100);
    expect(screen.getByLabelText(/1st %/i)).toBeDisabled();
    expect(screen.getByText(/^10000 bps$/i)).toBeInTheDocument();
    expect(screen.getByText(/starts both ranks at 50%/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));
    expect(screen.getByLabelText(/1st %/i)).toHaveValue(50);
    expect(screen.getByLabelText(/2nd %/i)).toHaveValue(50);
  });

  it("shows an inline error and blocks submission for an invalid first-place share", async () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "99.99" } });

    expect(screen.getByText(/first place.*between 0.01% and 99.98%/i)).toHaveAttribute(
      "role",
      "alert",
    );
    expect(screen.getByRole("button", { name: /deploy soroban contract/i })).toBeDisabled();
  });

  it("keeps concise local-time and on-chain deadline guidance", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(screen.getByLabelText(/settlement deadline \(your local time\)/i)).toHaveAttribute(
      "type",
      "datetime-local",
    );
    expect(screen.getByText(/stored on-chain as UTC/i)).toBeInTheDocument();
    expect(screen.getByText(/choose 1 hour to 90 days ahead/i)).toBeInTheDocument();
  });

  it.each([
    ["spring-forward gap", "2027-02-01T00:00:00Z", "2027-03-14T02:30"],
    ["fall-back repeated hour", "2026-10-01T00:00:00Z", "2026-11-01T01:30"],
  ])("rejects a %s before submission", async (_case, now, deadline) => {
    vi.stubEnv("TZ", "America/New_York");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse(now));
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    try {
      render(<CreateTournamentForm expectedPassphrase="P" />);
      fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
      fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
      fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
      fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
      fireEvent.change(screen.getByLabelText(/settlement deadline/i), {
        target: { value: deadline },
      });
      fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
      await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /not skipped or repeated by daylight saving/i,
      );
      expect(mockFetch).not.toHaveBeenCalled();
      expect(signAndSubmit).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("submits an unambiguous local time after the fall-back transition", async () => {
    vi.stubEnv("TZ", "America/New_York");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-10-01T00:00:00Z"));
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_1", unsignedXdr: "XDR_UNSIGNED", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    try {
      render(<CreateTournamentForm expectedPassphrase="P" />);
      fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
      fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
      fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
      fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
      fireEvent.change(screen.getByLabelText(/settlement deadline/i), {
        target: { value: "2026-11-01T02:30" },
      });
      fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
      await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

      await waitFor(() => expect(mockFetch).toHaveBeenCalled());
      const payload = JSON.parse(mockFetch.mock.calls[0]![1].body as string);
      expect(payload.settlementDeadline).toBe(Date.parse("2026-11-01T07:30:00Z") / 1000);
    } finally {
      clock.mockRestore();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("shows split-sum error when percentages do not sum to 100", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/2nd %/i), { target: { value: "30" } });
    expect(screen.getByText(/must sum to 100/i)).toBeInTheDocument();
  });

  it("renders an invalid referee wallet error beside the input with accessible feedback", async () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: "1" } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    const input = screen.getByLabelText(/referee wallet address/i);
    const feedback = await screen.findByText(/invalid stellar public key/i);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", feedback.id);
    expect(feedback).toHaveAttribute("role", "alert");
  });

  it("shows referee and other validation errors together", async () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/settlement deadline/i), {
      target: { value: new Date(Date.now() + 91 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16) },
    });

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    expect(await screen.findByText(/invalid stellar public key/i)).toBeInTheDocument();
    expect(await screen.findByText(/within 90 days/i)).toBeInTheDocument();
  });

  it("clears split-sum error when percentages sum to 100 again", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/2nd %/i), { target: { value: "30" } });
    expect(screen.getByText(/must sum to 100/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/2nd %/i), { target: { value: "20" } });
    expect(screen.queryByText(/must sum to 100/i)).not.toBeInTheDocument();
  });

  it("deploy button is disabled without a connected wallet", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    const btn = screen.getByRole("button", { name: /deploy soroban contract/i });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/deploying creates the tournament escrow/i)).toHaveTextContent(
      /cannot access your private key or sign for you/i,
    );
  });

  it("shows truncated wallet address chip after connecting", async () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    // WalletButton renders slice(0,6)…slice(-5)
    const prefix = MOCK_ORGANIZER.slice(0, 6);
    const suffix = MOCK_ORGANIZER.slice(-5);
    // Text is split across nodes, use regex to find text with both parts
    await waitFor(() => {
      const el = screen.getByText(new RegExp(prefix));
      expect(el).toBeInTheDocument();
    });
    await waitFor(() => {
      const el = screen.getByText(new RegExp(suffix));
      expect(el).toBeInTheDocument();
    });
  });

  it("happy path: POSTs create → signAndSubmit → redirects", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_1", unsignedXdr: "XDR_UNSIGNED", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);

    // Fill required fields
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "World Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1.5" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();
    fireEvent.change(screen.getByLabelText(/payout calculation/i), {
      target: { value: "descending" },
    });
    fireEvent.change(screen.getByLabelText(/1st %/i), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));
    fireEvent.click(screen.getByRole("button", { name: /add payout rank/i }));
    expect(screen.getByText(/5000 \/ 2000 \/ 1500 \/ 1000 \/ 500 bps/i)).toBeInTheDocument();

    // Connect wallet
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalledWith("P"));

    // Submit the form
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    // fetch called with /api/tournaments
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/tournaments",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({ "content-type": "application/json" }),
        }),
      );
    });

    // Verify the request body contains correct data
    const callArgs = mockFetch.mock.calls.find(
      (args: unknown[]) => typeof args[0] === "string" && args[0] === "/api/tournaments",
    );
    expect(callArgs).toBeDefined();
    const body = JSON.parse((callArgs![1] as RequestInit).body as string);
    // entryFee "1.5" XLM → 15000000 stroops
    expect(body.entryFee).toBe("15000000");
    expect(body.name).toBe("World Cup");
    expect(body.gameTitle).toBe("SF6");
    expect(body.organizerAddress).toBe(MOCK_ORGANIZER);
    expect(body.refereeAddress).toBe(REF);
    expect(body.settlementDeadline).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(body.distributionBps).toEqual([5000, 2000, 1500, 1000, 500]);

    // signAndSubmit called with correct args
    await waitFor(() =>
      expect(signAndSubmit).toHaveBeenCalledWith(
        "XDR_UNSIGNED",
        "deploy",
        "/api/tournaments/t_1/submit",
        "P",
      ),
    );

    await expectCreationSuccess("t_1");
    expect(localStorage.getItem("ggg:tournament-create-draft")).toBeNull();

    vi.unstubAllGlobals();
  });

  it("preserves a server error message even when it matches the former parser sentinel", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "INVALID_REQUEST", message: "Invalid API response" },
        }),
        {
          status: 422,
          headers: { "content-type": "application/json" },
        },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid API response"),
    );
    expect(push).not.toHaveBeenCalled();
    expect(signAndSubmit).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("shows error and does NOT redirect when signAndSubmit fails", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_fail", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("User rejected signing"),
    );

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("User rejected signing"),
    );
    expect(push).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("shows a structured on-chain failure and transaction explorer link", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_failed", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new SubmissionError("Transaction failed on-chain", {
        code: "TX_FAILED",
        txHash: "TX_FAIL",
        retryable: false,
      }),
    );

    render(<CreateTournamentForm expectedPassphrase="Test SDF Network ; September 2015" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Transaction failed on-chain"),
    );
    expect(screen.getByRole("link", { name: /view transaction/i })).toHaveAttribute(
      "href",
      "https://stellar.expert/explorer/testnet/tx/TX_FAIL",
    );
    expect(push).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("retries the same signed deployment after a submission error", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_recover", unsignedXdr: "DEPLOY_XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    (signAndSubmit as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error("Submission unavailable"))
      .mockResolvedValueOnce({ txHash: "TX_DEPLOY", status: "ACTIVE" });

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await screen.findByRole("dialog", { name: /transaction failed/i });
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    fireEvent.click(screen.getByRole("button", { name: /retry deployment/i }));

    await expectCreationSuccess("t_recover");
    expect(signAndSubmit).toHaveBeenCalledTimes(2);
    expect(signAndSubmit).toHaveBeenNthCalledWith(
      2,
      "DEPLOY_XDR",
      "deploy",
      "/api/tournaments/t_recover/submit",
      "P",
    );
    vi.unstubAllGlobals();
  });

  it("keeps deployment pending and prevents a duplicate submission", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            data: { tournamentId: "t_pending", unsignedXdr: "DEPLOY_XDR", network: "testnet" },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new SubmissionError("Confirmation delayed", {
        code: "SUBMIT_UNKNOWN",
        txHash: "TX_PENDING",
        retryable: true,
      }),
    );

    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    const deploy = screen.getByRole("button", { name: /deploy soroban contract/i });
    fireEvent.click(deploy);

    expect(await screen.findByText(/do not resubmit/i)).toBeInTheDocument();
    expect(deploy).toBeDisabled();
    expect(screen.queryByRole("button", { name: /retry deployment/i })).not.toBeInTheDocument();
    fireEvent.click(deploy);
    expect(signAndSubmit).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("shows follow-up guidance after a pending deployment is confirmed", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: { tournamentId: "t_pending", unsignedXdr: "DEPLOY_XDR", network: "testnet" },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: { status: "ACTIVE" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", mockFetch);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new SubmissionError("Confirmation delayed", {
        code: "SUBMIT_UNKNOWN",
        txHash: "TX_PENDING",
        retryable: true,
      }),
    );

    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    fireEvent.click(await screen.findByRole("button", { name: /check deployment status/i }));

    await expectCreationSuccess("t_pending");
    vi.unstubAllGlobals();
  });

  it("disables retry when a different organizer wallet is connected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            data: { tournamentId: "t_retry", unsignedXdr: "DEPLOY_XDR", network: "testnet" },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    (ensureWallet as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(MOCK_ORGANIZER)
      .mockResolvedValueOnce(REF);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Submission unavailable"),
    );

    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await screen.findByRole("dialog", { name: /transaction failed/i });
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    fireEvent.click(screen.getByRole("button", { name: /re-check wallet/i }));

    expect(await screen.findByText(/prepared for a different organizer/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry deployment/i })).toBeDisabled();
    expect(signAndSubmit).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("cover image upload: sends the file to the server and includes coverImageKey in create body", async () => {
    const mockFetch = vi
      .fn()
      // server upload
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: { key: "covers/123e4567-e89b-12d3-a456-426614174000.png" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      // POST /api/tournaments
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: { tournamentId: "t_img", unsignedXdr: "XDR", network: "testnet" },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    // Upload a cover image
    const file = new File(["img bytes"], "cover.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText(/cover image/i), { target: { files: [file] } });

    // Wait for server upload to complete.
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/uploads",
        expect.objectContaining({ method: "POST" }),
      );
    });
    expect(await screen.findByAltText(/tournament cover preview/i)).toBeInTheDocument();

    // Connect wallet and submit
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    // Verify coverImageKey is included in the create body
    await waitFor(() => {
      const tournamentCall = mockFetch.mock.calls.find(
        (args: unknown[]) => typeof args[0] === "string" && args[0] === "/api/tournaments",
      );
      expect(tournamentCall).toBeDefined();
      const body = JSON.parse((tournamentCall![1] as RequestInit).body as string);
      expect(body.coverImageKey).toBe("covers/123e4567-e89b-12d3-a456-426614174000.png");
    });
    vi.unstubAllGlobals();
  });

  it("modal is visible during the deploy flow", async () => {
    let resolveSign: (value: unknown) => void;
    const signPromise = new Promise((res) => {
      resolveSign = res;
    });
    (signAndSubmit as ReturnType<typeof vi.fn>).mockReturnValueOnce(signPromise);

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_modal", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    // Modal should show (signing or submitting phase)
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());

    // Resolve signing to unblock
    resolveSign!({ txHash: "TX", contractId: "C1", status: "ACTIVE" });
    await expectCreationSuccess("t_modal");

    vi.unstubAllGlobals();
  });

  it("entryFee conversion: 1 XLM → 10000000 stroops", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_fee", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() => {
      const call = mockFetch.mock.calls.find(
        (args: unknown[]) => typeof args[0] === "string" && args[0] === "/api/tournaments",
      );
      expect(call).toBeDefined();
      const body = JSON.parse((call![1] as RequestInit).body as string);
      expect(body.entryFee).toBe("10000000");
    });

    vi.unstubAllGlobals();
  });

  it("entryFee conversion: 0.5 XLM → 5000000 stroops", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_half", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "0.5" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() => {
      const call = mockFetch.mock.calls.find(
        (args: unknown[]) => typeof args[0] === "string" && args[0] === "/api/tournaments",
      );
      expect(call).toBeDefined();
      const body = JSON.parse((call![1] as RequestInit).body as string);
      expect(body.entryFee).toBe("5000000");
    });

    vi.unstubAllGlobals();
  });

  // ---------- entry-fee validation tests ----------

  it.each([
    [".", "entry fee must be a positive number"],
    ["abc", "entry fee must be a positive number"],
    ["-1.5", "entry fee must be a positive number"],
    ["", "entry fee is required"],
  ])(
    "invalid entry fee %j → shows field error, makes NO fetch call, phase stays idle",
    async (feeValue, expectedErrorPattern) => {
      const mockFetch = vi.fn();
      vi.stubGlobal("fetch", mockFetch);

      render(<CreateTournamentForm expectedPassphrase="P" />);
      fireEvent.change(screen.getByLabelText(/tournament name/i), {
        target: { value: "Cup" },
      });
      fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
      fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: feeValue } });
      fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
      fillSettlementDeadline();

      // Connect wallet so the submit button is enabled
      fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
      await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

      fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

      // Field-level error should appear
      await waitFor(() =>
        expect(screen.getByRole("alert")).toHaveTextContent(new RegExp(expectedErrorPattern, "i")),
      );

      // No network call made, modal NOT opened
      expect(mockFetch).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      vi.unstubAllGlobals();
    },
  );

  it("entry fee with 8 decimals (1.12345678) → rejected, no network call", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1.12345678" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/at most 7 decimal places/i),
    );
    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it("valid entry fee 1.1234567 (exactly 7 decimals) → accepted and sent as correct stroops", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_7dec", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    // 1.1234567 XLM → 11234567 stroops
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1.1234567" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();

    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() => {
      const call = mockFetch.mock.calls.find(
        (args: unknown[]) => typeof args[0] === "string" && args[0] === "/api/tournaments",
      );
      expect(call).toBeDefined();
      const body = JSON.parse((call![1] as RequestInit).body as string);
      expect(body.entryFee).toBe("11234567");
    });

    vi.unstubAllGlobals();
  });

  it("a failed optional cover upload can be removed so deployment is re-enabled", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: { message: "Invalid file type." } }), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());

    const file = new File(["img bytes"], "cover.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText(/cover image/i), { target: { files: [file] } });

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Invalid file type."));
    expect(screen.queryByText(/Uploaded:/i)).not.toBeInTheDocument();
    expect(screen.queryByAltText(/tournament cover preview/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /deploy soroban contract/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /remove cover image/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /deploy soroban contract/i })).toBeEnabled(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});

describe("stale authenticated form", () => {
  it("shows a login message instead of parsing a non-JSON 401 response", async () => {
    vi.clearAllMocks();
    (ensureWallet as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_ORGANIZER);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockResolvedValue({ txHash: "TX123" });
    const mockFetch = vi
      .fn()
      .mockResolvedValue(new Response("METHOD NOT ALLOWED", { status: 401 }));
    vi.stubGlobal("fetch", mockFetch);
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
    fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
    fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
    fillSettlementDeadline();
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Your session has ended. Please log in again.",
      ),
    );
    expect(signAndSubmit).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it.each([
    [401, "UNAUTHORIZED", "Your session has ended. Please log in again."],
    [
      403,
      "FORBIDDEN",
      "Only organizer accounts can create tournaments. Sign in with your organizer account.",
    ],
    [
      403,
      "CSRF_VIOLATION",
      "This request was blocked for security. Reload the page and try again.",
    ],
  ] as const)(
    "handles a structured %i %s response without submitting",
    async (status, code, shown) => {
      vi.clearAllMocks();
      (ensureWallet as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_ORGANIZER);
      const mockFetch = vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ ok: false, error: { code, message: "Authentication required" } }),
            { status, headers: { "content-type": "application/json" } },
          ),
        );
      vi.stubGlobal("fetch", mockFetch);

      render(<CreateTournamentForm expectedPassphrase="P" />);
      fireEvent.change(screen.getByLabelText(/tournament name/i), { target: { value: "Cup" } });
      fireEvent.change(screen.getByLabelText(/game title/i), { target: { value: "SF6" } });
      fireEvent.change(screen.getByLabelText(/entry fee/i), { target: { value: "1" } });
      fireEvent.change(screen.getByLabelText(/referee/i), { target: { value: REF } });
      fillSettlementDeadline();
      fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
      await waitFor(() => expect(ensureWallet).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(shown));
      expect(signAndSubmit).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    },
  );
  it("creates free entry with an exact organizer prize and restores both draft settings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: true,
              data: { tournamentId: "free-cup", unsignedXdr: "AAAA", network: "testnet" },
            }),
          ),
      ),
    );
    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    fireEvent.change(screen.getByLabelText("Entry type"), { target: { value: "FREE" } });
    fireEvent.change(screen.getByLabelText(/optional organizer prize/i), {
      target: { value: "100.0000001" },
    });
    expect(screen.getByLabelText(/entry fee/i)).toBeDisabled();
    expect(screen.getByLabelText(/entry fee/i)).toHaveValue("0");
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem("ggg:tournament-create-draft")!)).toMatchObject({
        entryMode: "FREE",
        sponsoredPrize: "100.0000001",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(JSON.parse(init!.body as string)).toMatchObject({
      entryMode: "FREE",
      entryFee: "0",
      sponsoredPrize: "1000000001",
    });
    vi.unstubAllGlobals();
  });
  it("restores a free-entry draft without requiring a paid fee", async () => {
    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Free Cup",
        gameTitle: "Game",
        entryMode: "FREE",
        sponsoredPrize: "100",
        entryFee: "",
        asset: "XLM",
        settlementDeadline: "",
        splits: [100],
      }),
    );
    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(await screen.findByDisplayValue("Free Cup")).toBeInTheDocument();
    expect(screen.getByLabelText("Entry type")).toHaveValue("FREE");
    expect(screen.getByLabelText(/optional organizer prize/i)).toHaveValue("100");
    expect(screen.getByLabelText(/entry fee/i)).toBeDisabled();
  });
});

describe("CreateTournamentForm · Standard 60/30/10 preset (#436)", () => {
  const DRAFT_KEY = "ggg:tournament-create-draft";
  const presets = () => screen.getByRole("group", { name: "Payout presets" });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (ensureWallet as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_ORGANIZER);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockResolvedValue({
      txHash: "TX123",
      contractId: "C1",
      status: "ACTIVE",
    });
  });

  it("offers Winner takes all, Standard 60/30/10 and Custom side by side", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    for (const name of ["Winner takes all", "Standard 60/30/10", "Custom"]) {
      expect(within(presets()).getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it.each(["equal", "descending", "custom"])(
    "fills 6000 / 3000 / 1000 from %s mode and marks it selected",
    (mode) => {
      render(<CreateTournamentForm expectedPassphrase="P" />);
      fireEvent.change(screen.getByLabelText(/payout calculation/i), { target: { value: mode } });

      fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));

      expect(screen.getByText("6000 / 3000 / 1000 bps")).toBeInTheDocument();
      expect(screen.getByLabelText("1st %")).toHaveValue(60);
      expect(screen.getByLabelText("2nd %")).toHaveValue(30);
      expect(screen.getByLabelText("3rd %")).toHaveValue(10);
      expect(screen.getByRole("button", { name: "Standard 60/30/10" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByTestId("active-payout-preset")).toHaveTextContent("Standard 60/30/10");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it("switches between Winner takes all, Standard and Custom without stale ranks", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);

    fireEvent.click(screen.getByRole("button", { name: "Winner takes all" }));
    expect(screen.getByText("10000 bps")).toBeInTheDocument();
    expect(screen.getByTestId("active-payout-preset")).toHaveTextContent("Winner takes all");

    fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));
    expect(screen.getByText("6000 / 3000 / 1000 bps")).toBeInTheDocument();
    expect(screen.queryByLabelText("Rank 4 %")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    expect(screen.getByLabelText(/payout calculation/i)).toHaveValue("custom");
    expect(screen.getByLabelText("2nd %")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("2nd %"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("3rd %"), { target: { value: "15" } });
    expect(screen.getByText("6000 / 2500 / 1500 bps")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Custom" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("active-payout-preset")).toHaveTextContent("Custom");
  });

  it("keeps Custom validation: 1–10 ranks and exactly 10,000 BPS", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));

    fireEvent.change(screen.getByLabelText("3rd %"), { target: { value: "9.99" } });
    expect(screen.getByText(/must sum to 100.*currently 99.99/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /deploy soroban contract/i })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("3rd %"), { target: { value: "10" } });
    expect(screen.queryByText(/must sum to 100/i)).not.toBeInTheDocument();

    const add = screen.getByRole("button", { name: "Add payout rank" });
    for (let rank = 4; rank <= 10; rank += 1) fireEvent.click(add);
    expect(screen.getByLabelText("Rank 10 %")).toBeInTheDocument();
    expect(add).toBeDisabled();
    expect(screen.getByText(/must sum to 100/i)).toBeInTheDocument();
  });

  it("restores Standard from the draft and Clear Draft returns to the default", async () => {
    const first = render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).toContain('"splits":[60,30,10]'));
    first.unmount();

    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(await screen.findByText("6000 / 3000 / 1000 bps")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Standard 60/30/10" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Winner takes all" }));
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).toContain('"splits":[100]'));

    fireEvent.click(screen.getByRole("button", { name: /clear draft/i }));
    expect(screen.getByText("6000 / 2000 / 2000 bps")).toBeInTheDocument();
    expect(screen.getByTestId("active-payout-preset")).toHaveTextContent("Top 3");
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).toBeNull());
  });

  it("submits the Standard vector unchanged to the existing create API", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_std", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));
    await fillValidTournament();
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() => expect(signAndSubmit).toHaveBeenCalled());
    const call = mockFetch.mock.calls.find(([url]) => url === "/api/tournaments");
    expect(JSON.parse((call![1] as RequestInit).body as string).distributionBps).toEqual([
      6000, 3000, 1000,
    ]);
    vi.unstubAllGlobals();
  });
});

describe("CreateTournamentForm · pre-signing payout review (#437)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (ensureWallet as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_ORGANIZER);
  });

  it("shows the ordered review above the deploy button for every payout mode", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.change(screen.getByLabelText(/optional organizer prize/i), {
      target: { value: "10" },
    });
    const review = () => screen.getByTestId("payout-review");
    const deploy = screen.getByRole("button", { name: /deploy soroban contract/i });
    expect(
      review().compareDocumentPosition(deploy) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Winner takes all" }));
    expect(within(review()).getByTestId("payout-vector")).toHaveTextContent("[10000]");
    expect(within(review()).getByTestId("payout-review-rank-1")).toHaveTextContent(
      "10.0000000 XLM",
    );

    fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));
    expect(within(review()).getByTestId("payout-vector")).toHaveTextContent("[6000, 3000, 1000]");
    expect(within(review()).getByTestId("payout-review-rank-2")).toHaveTextContent("3.0000000 XLM");

    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    fireEvent.change(screen.getByLabelText("2nd %"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("3rd %"), { target: { value: "15" } });
    expect(within(review()).getByTestId("payout-vector")).toHaveTextContent("[6000, 2500, 1500]");
    expect(within(review()).getByTestId("payout-review-rank-3")).toHaveTextContent("1.5000000 XLM");
  });

  it("signs exactly the vector shown in the review", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_review", unsignedXdr: "XDR", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    render(<CreateTournamentForm expectedPassphrase="P" />);
    fireEvent.click(screen.getByRole("button", { name: "Standard 60/30/10" }));
    await fillValidTournament();
    const shown = screen.getByTestId("payout-vector").textContent!;
    expect(signAndSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await waitFor(() => expect(signAndSubmit).toHaveBeenCalled());
    const call = mockFetch.mock.calls.find(([url]) => url === "/api/tournaments");
    const sent = JSON.parse((call![1] as RequestInit).body as string).distributionBps;
    expect(shown).toBe(`distribution_bps: [${sent.join(", ")}]`);
    vi.unstubAllGlobals();
  });
});

describe("CreateTournamentForm — public discovery (#439)", () => {
  function mockCreateResponse() {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { tournamentId: "t_439", unsignedXdr: "XDR_UNSIGNED", network: "testnet" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);
    return mockFetch;
  }

  function createBody(mockFetch: ReturnType<typeof vi.fn>) {
    const call = mockFetch.mock.calls.find(([url]) => url === "/api/tournaments");
    expect(call).toBeDefined();
    return JSON.parse((call![1] as RequestInit).body as string);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (ensureWallet as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_ORGANIZER);
    (signAndSubmit as ReturnType<typeof vi.fn>).mockResolvedValue({
      txHash: "TX123",
      contractId: "C1",
      status: "ACTIVE",
    });
  });

  it("defaults to Unlisted and explains listing is not a privacy guarantee", () => {
    render(<CreateTournamentForm expectedPassphrase="P" />);
    const group = screen.getByRole("group", { name: /public discovery/i });
    expect(within(group).getByRole("radio", { name: /unlisted/i })).toBeChecked();
    expect(within(group).getByRole("radio", { name: /^listed/i })).not.toBeChecked();
    expect(group).toHaveAccessibleDescription(/not a privacy setting/i);
    expect(group).toHaveAccessibleDescription(/public on the stellar network/i);
    expect(screen.getByLabelText(/public organizer name \(optional\)/i)).not.toBeRequired();
    expect(screen.getByText(/username and email stay private/i)).toBeInTheDocument();
    const preview = screen.getByRole("region", { name: /public tournament preview/i });
    expect(within(preview).getByText("Unlisted (direct link only)")).toBeInTheDocument();
  });

  it("submits UNLISTED by default", async () => {
    const mockFetch = mockCreateResponse();
    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const body = createBody(mockFetch);
    expect(body.visibility).toBe("UNLISTED");
    expect(body.organizerPublicName).toBe("");
    vi.unstubAllGlobals();
  });

  it("requires a public organizer name before creating a Listed tournament", async () => {
    const mockFetch = mockCreateResponse();
    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    fireEvent.click(screen.getByRole("radio", { name: /^listed/i }));
    const nameInput = screen.getByLabelText(/^public organizer name$/i);
    expect(nameInput).toBeRequired();

    // An empty value is stopped by the browser's required check.
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    expect((nameInput as HTMLInputElement).validity.valueMissing).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();

    // Whitespace passes `required` but not the shared schema, which explains why inline.
    fireEvent.change(nameInput, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    const feedback = await screen.findByText(/listed tournaments need a public organizer name/i);
    expect(feedback).toHaveAttribute("role", "alert");
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(mockFetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("submits the Listed choice and public organizer name", async () => {
    const mockFetch = mockCreateResponse();
    render(<CreateTournamentForm expectedPassphrase="P" />);
    await fillValidTournament();
    fireEvent.click(screen.getByRole("radio", { name: /^listed/i }));
    fireEvent.change(screen.getByLabelText(/^public organizer name$/i), {
      target: { value: "Manila Fight Club" },
    });
    const preview = screen.getByRole("region", { name: /public tournament preview/i });
    expect(within(preview).getByText("Listed")).toBeInTheDocument();
    expect(within(preview).getByText("Manila Fight Club")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /deploy soroban contract/i }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const body = createBody(mockFetch);
    expect(body.visibility).toBe("LISTED");
    expect(body.organizerPublicName).toBe("Manila Fight Club");
    await expectCreationSuccess("t_439");
    vi.unstubAllGlobals();
  });

  it("restores the discovery choice from a saved draft and clears it", async () => {
    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Saved Cup",
        gameTitle: "SF6",
        entryFee: "1",
        asset: "XLM",
        settlementDeadline: "",
        splits: [60, 20, 20],
        visibility: "LISTED",
        organizerPublicName: "Saved Host",
      }),
    );
    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(await screen.findByDisplayValue("Saved Host")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^listed/i })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: /clear draft/i }));
    expect(screen.getByRole("radio", { name: /unlisted/i })).toBeChecked();
    expect(screen.getByLabelText(/public organizer name/i)).toHaveValue("");
  });

  it("restores older drafts without a discovery choice as Unlisted", async () => {
    localStorage.setItem(
      "ggg:tournament-create-draft",
      JSON.stringify({
        name: "Old Cup",
        gameTitle: "SF6",
        entryFee: "1",
        asset: "XLM",
        settlementDeadline: "",
        splits: [60, 20, 20],
      }),
    );
    render(<CreateTournamentForm expectedPassphrase="P" />);
    expect(await screen.findByDisplayValue("Old Cup")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /unlisted/i })).toBeChecked();
  });
});
