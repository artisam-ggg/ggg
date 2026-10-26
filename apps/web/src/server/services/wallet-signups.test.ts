import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth-guards", () => ({
  requireUser: vi.fn(async () => ({ id: "admin", role: "ADMIN" })),
}));
vi.mock("@/lib/db", () => ({ prisma: { $queryRaw: vi.fn() } }));
import { prisma } from "@/lib/db";
import { adminActivityQuerySchema } from "@/lib/validation/admin-activity";
import { listWalletSignups } from "./wallet-signups";

beforeEach(() => vi.clearAllMocks());

describe("wallet report totals", () => {
  it("retains the full filtered count even when the requested page is empty", async () => {
    vi.mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 81n }]);
    const result = await listWalletSignups(
      adminActivityQuerySchema.parse({
        source: "wallets",
        page: 10,
        take: 10,
        search: "Player",
        role: ["PLAYER", "REFEREE"],
        startDate: "2026-10-01",
      }),
      { includeTotal: true },
    );
    expect(result.items).toEqual([]);
    expect(result.total).toBe(81);
    const rows = vi.mocked(prisma.$queryRaw).mock.calls[0]![0] as {
      values: unknown[];
      text: string;
    };
    const count = vi.mocked(prisma.$queryRaw).mock.calls[1]![0] as {
      values: unknown[];
      text: string;
    };
    expect(count.values).toEqual(rows.values.slice(0, count.values.length));
    expect(count.text).toContain("SELECT count(*) AS total FROM profiles WHERE");
    expect(count.text).not.toContain("OFFSET");
  });

  it("avoids recounting every batch when exporting a report", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);
    await listWalletSignups(adminActivityQuerySchema.parse({ source: "wallets", take: 100 }));
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
