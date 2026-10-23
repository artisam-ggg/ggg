import { afterAll, describe, expect, it, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth-guards", () => ({
  requireUser: vi.fn(async () => ({ id: "test-admin", role: "ADMIN" })),
}));
import { prisma } from "@/lib/db";
import { adminActivityQuerySchema } from "@/lib/validation/admin-activity";
import { recordWalletSignup, listWalletSignups, getWalletSignupOverview } from "./wallet-signups";
const address = Keypair.random().publicKey();
afterAll(async () => {
  await prisma.walletSignup.deleteMany({ where: { walletAddress: address } });
  await prisma.$disconnect();
});
describe("unique wallet signup persistence", () => {
  it("counts concurrent connections exactly once and preserves every observed role/network", async () => {
    const before = await getWalletSignupOverview();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        recordWalletSignup({
          walletAddress: address,
          role: index % 2 ? "REFEREE" : "PLAYER",
          network: index % 2 ? "public" : "testnet",
        }),
      ),
    );
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect((await getWalletSignupOverview()).total).toBe(before.total + 1);
    const profile = await listWalletSignups(
      adminActivityQuerySchema.parse({ source: "wallets", search: address }),
    );
    expect(profile.items).toHaveLength(1);
    expect(profile.items[0]).toMatchObject({
      walletAddress: address,
      status: "CONNECTED",
      email: null,
      contactNumber: null,
    });
    expect(profile.items[0]?.role).toContain("PLAYER");
    expect(profile.items[0]?.role).toContain("REFEREE");
    expect(profile.items[0]?.details).toContain("testnet");
    expect(profile.items[0]?.details).toContain("public");
  });
  it("includes existing confirmed activity without requiring a connection backfill", async () => {
    const participant = await prisma.participant.findFirst({ select: { playerAddr: true } });
    if (!participant) return;
    const result = await listWalletSignups(
      adminActivityQuerySchema.parse({ source: "wallets", search: participant.playerAddr }),
    );
    expect(result.items[0]).toMatchObject({
      walletAddress: participant.playerAddr,
      status: "ON_CHAIN_ACTIVITY",
    });
  });
});
