import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { TransactionBuilder } from "@stellar/stellar-sdk";

const { refresh, signAndSubmit } = vi.hoisted(() => ({ refresh: vi.fn(), signAndSubmit: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("./WalletButton", () => ({
  WalletButton: ({ onConnected }: { onConnected: (address: string) => void }) => (
    <button onClick={() => onConnected("GORG")}>Connect organizer</button>
  ),
}));
vi.mock("@/lib/wallet", () => ({
  signAndSubmit,
  SubmissionError: class extends Error {
    constructor(
      message: string,
      public details: { code: string; txHash?: string },
    ) {
      super(message);
    }
  },
}));
import { SubmissionError } from "@/lib/wallet";
import { SponsorshipCard } from "./SponsorshipCard";

const props = {
  tournamentId: "cup",
  organizerAddr: "GORG",
  passphrase: "P",
  asset: "XLM" as const,
  funded: "0",
  returned: "0",
  canFund: true,
  canReturn: false,
};
const fetchMock = vi.fn();
beforeEach(() => {
  vi.restoreAllMocks();
  refresh.mockReset();
  signAndSubmit.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ ok: true, data: { unsignedXdr: "XDR", network: "testnet" } })),
  );
  vi.spyOn(TransactionBuilder, "fromXDR").mockReturnValue({
    hash: () => new Uint8Array(32),
  } as never);
  signAndSubmit.mockResolvedValue({ txHash: "a".repeat(64) });
});
async function fund() {
  render(<SponsorshipCard {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Connect organizer" }));
  fireEvent.change(screen.getByLabelText(/add prize/i), { target: { value: "100.0000001" } });
  fireEvent.click(screen.getByRole("button", { name: "Fund prize" }));
}
it("prepares exact amounts, signs funding, and refreshes after confirmation", async () => {
  await fund();
  await screen.findByText("Organizer funding confirmed.");
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
    action: "FUND",
    amount: "1000000001",
  });
  expect(signAndSubmit).toHaveBeenCalledWith(
    "XDR",
    "fund_prize",
    "/api/tournaments/cup/submit",
    "P",
  );
  expect(refresh).toHaveBeenCalledOnce();
});
it("keeps uncertain funding pending and checks confirmation without broadcasting again", async () => {
  signAndSubmit.mockRejectedValue(
    new SubmissionError("Pending", { code: "TX_TIMEOUT", txHash: "a".repeat(64) }),
  );
  await fund();
  await screen.findByText(/confirmation is pending/i);
  expect(screen.getByRole("button", { name: "Fund prize" })).toBeDisabled();
  expect(screen.getByText(/confirmed funding: 0.0000000/i)).toBeInTheDocument();
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ ok: true, data: { hash: "a".repeat(64), status: "SUCCESS" } })),
  );
  fireEvent.click(screen.getByRole("button", { name: "Check confirmation" }));
  await screen.findByText("Transaction confirmed.");
  expect(signAndSubmit).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});
it("shows a rejected signature clearly and permits another attempt", async () => {
  signAndSubmit.mockRejectedValue(new Error("Signature rejected. Nothing was submitted."));
  await fund();
  await screen.findByRole("alert");
  await waitFor(() => expect(screen.getByRole("button", { name: "Fund prize" })).toBeEnabled());
  expect(refresh).not.toHaveBeenCalled();
});
