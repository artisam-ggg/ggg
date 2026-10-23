import { beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
vi.mock("@/lib/csrf", () => ({ assertSameOrigin: vi.fn(), CsrfError: class extends Error {} }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/server/services/wallet-signups", () => ({ recordWalletSignup: vi.fn() }));
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { recordWalletSignup } from "@/server/services/wallet-signups";
import { POST } from "./route";
const address = Keypair.random().publicKey();
const req = (body: unknown) =>
  new Request("http://localhost:3000/api/wallet-signups", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const input = { walletAddress: address, role: "PLAYER", network: "testnet" };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(assertSameOrigin).mockReturnValue(undefined);
  vi.mocked(rateLimit).mockResolvedValue({ ok: true, remaining: 10 });
  vi.mocked(recordWalletSignup).mockResolvedValue({ created: true });
});
describe("wallet signup endpoint", () => {
  it("bounds the request body before parsing", async () => {
    expect((await POST(req({ walletAddress: "G".repeat(5000) }))).status).toBe(413);
    expect(recordWalletSignup).not.toHaveBeenCalled();
  });
  it("allows an anonymous validated connection without granting any account role", async () => {
    const response = await POST(req(input));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual({ ok: true, data: { created: true } });
  });
  it.each([
    { ...input, walletAddress: "invalid" },
    { ...input, role: "ADMIN" },
    { ...input, email: "injected@example.com" },
    { ...input, network: "invalid" },
  ])("rejects invalid or privileged data %s", async (body) => {
    expect((await POST(req(body))).status).toBe(400);
    expect(recordWalletSignup).not.toHaveBeenCalled();
  });
  it("rejects cross-origin registration", async () => {
    vi.mocked(assertSameOrigin).mockImplementation(() => {
      throw new CsrfError();
    });
    expect((await POST(req(input))).status).toBe(403);
    expect(recordWalletSignup).not.toHaveBeenCalled();
  });
  it("rate limits anonymous registrations", async () => {
    vi.mocked(rateLimit).mockResolvedValue({ ok: false, remaining: 0 });
    expect((await POST(req(input))).status).toBe(429);
    expect(recordWalletSignup).not.toHaveBeenCalled();
  });
});
