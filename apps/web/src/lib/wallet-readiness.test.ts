import { beforeEach, describe, expect, it, vi } from "vitest";

const freighter = vi.hoisted(() => ({
  isConnected: vi.fn(),
  isAllowed: vi.fn(),
  getAddress: vi.fn(),
  getNetwork: vi.fn(),
  requestAccess: vi.fn(),
  signTransaction: vi.fn(),
}));
vi.mock("@stellar/freighter-api", () => ({ default: freighter }));

import { readWalletReadOnly } from "./wallet-readiness";

const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const TESTNET = "Test SDF Network ; September 2015";
const PUBLIC = "Public Global Stellar Network ; September 2015";

describe("readWalletReadOnly", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    freighter.isConnected.mockResolvedValue({ isConnected: true });
    freighter.isAllowed.mockResolvedValue({ isAllowed: true });
    freighter.getAddress.mockResolvedValue({ address: ADDRESS });
    freighter.getNetwork.mockResolvedValue({ network: "TESTNET", networkPassphrase: TESTNET });
  });

  it("reads address and network from an allowed Varial without prompting", async () => {
    await expect(readWalletReadOnly(TESTNET)).resolves.toEqual({
      status: "connected",
      address: ADDRESS,
      passphrase: TESTNET,
    });
    expect(freighter.requestAccess).not.toHaveBeenCalled();
    expect(freighter.signTransaction).not.toHaveBeenCalled();
  });

  it("reports the wallet's actual network so wrong-network can be shown", async () => {
    freighter.getNetwork.mockResolvedValue({ network: "PUBLIC", networkPassphrase: PUBLIC });
    await expect(readWalletReadOnly(TESTNET)).resolves.toMatchObject({ passphrase: PUBLIC });
  });

  it.each([
    ["not installed", () => freighter.isConnected.mockResolvedValue({ isConnected: false })],
    ["site not allowed", () => freighter.isAllowed.mockResolvedValue({ isAllowed: false })],
    [
      "locked",
      () => freighter.getAddress.mockResolvedValue({ address: "", error: { message: "locked" } }),
    ],
    ["extension throws", () => freighter.isConnected.mockRejectedValue(new Error("boom"))],
  ])("is disconnected when %s, and never requests access", async (_label, arrange) => {
    arrange();
    await expect(readWalletReadOnly(TESTNET)).resolves.toEqual({ status: "disconnected" });
    expect(freighter.requestAccess).not.toHaveBeenCalled();
  });

  it("falls back to an approved mobile session address on the expected chain", async () => {
    freighter.isConnected.mockResolvedValue({ isConnected: false });
    await expect(readWalletReadOnly(TESTNET, ADDRESS)).resolves.toEqual({
      status: "connected",
      address: ADDRESS,
      passphrase: TESTNET,
    });
  });
});
