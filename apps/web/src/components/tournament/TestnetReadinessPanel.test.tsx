import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const freighter = vi.hoisted(() => ({
  isConnected: vi.fn(),
  isAllowed: vi.fn(),
  getAddress: vi.fn(),
  getNetwork: vi.fn(),
  requestAccess: vi.fn(),
  signTransaction: vi.fn(),
}));
vi.mock("@stellar/freighter-api", () => ({ default: freighter }));

import { TestnetReadinessPanel } from "./TestnetReadinessPanel";

const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const TESTNET = "Test SDF Network ; September 2015";
const PUBLIC = "Public Global Stellar Network ; September 2015";

type Api = { rpc: { status: string }; balance: unknown } | "fail";
let api: Api;
const fetchMock = vi.fn(async (url: string) => {
  void url;
  if (api === "fail") throw new TypeError("network down");
  return Response.json({ ok: true, data: api });
});

function renderPanel(knownAddress: string | null = null) {
  return render(
    <TestnetReadinessPanel
      context="join"
      expectedPassphrase={TESTNET}
      requiredStroops="20000000"
      knownAddress={knownAddress}
    />,
  );
}
const cell = (key: string) => document.querySelector<HTMLElement>(`[data-readiness="${key}"]`)!;
async function settled() {
  await waitFor(() => expect(document.querySelectorAll('[data-state="checking"]')).toHaveLength(0));
}

describe("TestnetReadinessPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    freighter.isConnected.mockResolvedValue({ isConnected: true });
    freighter.isAllowed.mockResolvedValue({ isAllowed: true });
    freighter.getAddress.mockResolvedValue({ address: ADDRESS });
    freighter.getNetwork.mockResolvedValue({ networkPassphrase: TESTNET });
    api = { rpc: { status: "ok" }, balance: { status: "funded", balanceStroops: "50000000" } };
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows all four signals ok and announces readiness politely", async () => {
    renderPanel();
    await settled();
    for (const key of ["wallet", "network", "balance", "rpc"])
      expect(cell(key)).toHaveAttribute("data-state", "ok");
    expect(screen.getByText(/^Ready:/)).toHaveAttribute("aria-live", "polite");
    expect(within(cell("wallet")).getByText("GBZXN7…NMADI")).toBeInTheDocument();
    expect(within(cell("balance")).getByText("5 XLM")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/readiness?address=${ADDRESS}`,
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("disconnected wallet: shows recovery, waits on network/balance, RPC still checked", async () => {
    freighter.isConnected.mockResolvedValue({ isConnected: false });
    renderPanel();
    await settled();
    expect(cell("wallet")).toHaveAttribute("data-state", "failure");
    expect(
      within(cell("wallet")).getByText(/unlock Varial and allow this site/),
    ).toBeInTheDocument();
    expect(cell("network")).toHaveAttribute("data-state", "waiting");
    expect(cell("balance")).toHaveAttribute("data-state", "waiting");
    expect(cell("rpc")).toHaveAttribute("data-state", "ok");
    expect(fetchMock).toHaveBeenCalledWith("/api/readiness", expect.anything());
  });

  it("wrong network: tells the player which network to switch to", async () => {
    freighter.getNetwork.mockResolvedValue({ networkPassphrase: PUBLIC });
    renderPanel();
    await settled();
    expect(cell("network")).toHaveAttribute("data-state", "failure");
    expect(
      within(cell("network")).getByText(/switch the network to Stellar Testnet/),
    ).toBeInTheDocument();
  });

  it.each([
    [{ status: "funded", balanceStroops: "10000000" }, /at least 2 XLM/],
    [{ status: "unfunded" }, /no XLM yet/],
  ])("low Testnet XLM (%j) links to Friendbot without funding", async (balance, text) => {
    api = { rpc: { status: "ok" }, balance };
    renderPanel();
    await settled();
    expect(cell("balance")).toHaveAttribute("data-state", "failure");
    expect(within(cell("balance")).getByText(text)).toBeInTheDocument();
    const link = within(cell("balance")).getByRole("link", { name: /Friendbot/ });
    expect(link).toHaveAttribute("target", "_blank");
  });

  it.each([
    [{ rpc: { status: "timeout" }, balance: null }, "Timed out"],
    [{ rpc: { status: "error" }, balance: null }, "Unavailable"],
    ["fail" as const, "Unavailable"],
  ])("RPC failure (%j) shows recovery", async (response, value) => {
    freighter.isConnected.mockResolvedValue({ isConnected: false });
    api = response;
    renderPanel();
    await settled();
    expect(cell("rpc")).toHaveAttribute("data-state", "failure");
    expect(within(cell("rpc")).getByText(value)).toBeInTheDocument();
    expect(within(cell("rpc")).getByText(/Nothing was sent/)).toBeInTheDocument();
  });

  it("recovers by keyboard: Tab to Re-check, Enter re-reads read-only state", async () => {
    const user = userEvent.setup();
    freighter.isConnected.mockResolvedValue({ isConnected: false });
    renderPanel();
    await settled();
    expect(cell("wallet")).toHaveAttribute("data-state", "failure");

    freighter.isConnected.mockResolvedValue({ isConnected: true });
    await user.tab();
    const recheck = screen.getByRole("button", { name: "Re-check" });
    expect(recheck).toHaveFocus();
    await user.keyboard("{Enter}");
    await settled();
    expect(cell("wallet")).toHaveAttribute("data-state", "ok");
    expect(screen.getByText(/^Ready:/)).toBeInTheDocument();
  });

  it("never requests wallet access, signs, or calls a mutating endpoint", async () => {
    renderPanel(ADDRESS);
    await settled();
    expect(freighter.requestAccess).not.toHaveBeenCalled();
    expect(freighter.signTransaction).not.toHaveBeenCalled();
    for (const [url, init] of fetchMock.mock.calls as unknown as [string, RequestInit?][]) {
      expect(url).toMatch(/^\/api\/readiness/);
      expect(init?.method ?? "GET").toBe("GET");
    }
  });
});
