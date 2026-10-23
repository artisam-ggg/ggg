import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/analytics", () => ({ captureWalletSignedUp: vi.fn() }));
import { captureWalletSignedUp } from "@/lib/analytics";
import { trackWalletSignup } from "./wallet-signup";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("wallet signup tracking", () => {
  it("records a new wallet independently of optional analytics configuration", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, data: { created: true } }));
    await trackWalletSignup("GPLAYER", "PLAYER", {
      network: "Stellar Testnet",
      tournamentId: "t1",
    });
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      walletAddress: "GPLAYER",
      role: "PLAYER",
      network: "testnet",
    });
    expect(captureWalletSignedUp).toHaveBeenCalledOnce();
  });
  it("does not emit another signup when the server recognizes the wallet", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, data: { created: false } }));
    await trackWalletSignup("GPLAYER", "PLAYER", { network: "Stellar Public Network" });
    expect(captureWalletSignedUp).not.toHaveBeenCalled();
  });
  it.each(["network", "server", "invalid-response"])(
    "keeps wallet access working on %s failure",
    async (condition) => {
      if (condition === "network") fetchMock.mockRejectedValue(new Error("Offline"));
      else
        fetchMock.mockResolvedValue(
          condition === "server"
            ? new Response("Unavailable", { status: 503 })
            : Response.json({ ok: true, data: { created: "yes" } }),
        );
      await expect(
        trackWalletSignup("GPLAYER", "PLAYER", { network: "Stellar Testnet" }),
      ).resolves.toBeUndefined();
      expect(captureWalletSignedUp).not.toHaveBeenCalled();
    },
  );
});
