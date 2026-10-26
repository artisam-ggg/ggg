import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("./admin-activity", () => ({ getAdminActivity: vi.fn() }));
import { requireUser } from "@/lib/auth-guards";
import { getAdminActivity, type AdminActivityItem } from "./admin-activity";
import { adminActivityQuerySchema } from "@/lib/validation/admin-activity";
import { collectActivityReport } from "./admin-reports";
const item: AdminActivityItem = {
  id: "a",
  timestamp: new Date(0).toISOString(),
  activity: "REGISTERED",
  walletAddress: "GPLAYER",
  role: "PLAYER",
  username: "Name",
  email: "private@example.com",
  contactNumber: "+123",
  status: "CONFIRMED",
  tournamentId: "t1",
  tournamentName: "Cup",
  txHash: "tx",
  details: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
});
describe("report collection", () => {
  it("exports every matching page while retaining filters and ignoring display pagination", async () => {
    vi.mocked(getAdminActivity)
      .mockResolvedValueOnce({ items: [item], nextCursor: "next" })
      .mockResolvedValueOnce({ items: [{ ...item, id: "b" }], nextCursor: null });
    const result = await collectActivityReport(
      adminActivityQuerySchema.parse({
        cursor: "visible-page",
        page: 3,
        take: 1,
        search: "Name",
        startDate: "2026-10-01",
        endDate: "2026-10-23",
        status: ["CONFIRMED", "SUBMITTED"],
        role: ["PLAYER", "REFEREE"],
        activity: "REGISTERED",
      }),
    );
    expect(result.items).toHaveLength(2);
    const filters = {
      startDate: "2026-10-01",
      endDate: "2026-10-23",
      status: ["CONFIRMED", "SUBMITTED"],
      role: ["PLAYER", "REFEREE"],
      activity: ["REGISTERED"],
    };
    expect(result).toMatchObject(filters);
    for (const [query] of vi.mocked(getAdminActivity).mock.calls)
      expect(query).toMatchObject(filters);
    expect(getAdminActivity).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ cursor: undefined, page: undefined, take: 100, search: "Name" }),
    );
    expect(getAdminActivity).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor: "next" }),
    );
  });
  it("does not return a misleading empty export when PostHog is unavailable", async () => {
    vi.mocked(getAdminActivity).mockResolvedValue({
      items: [],
      nextCursor: null,
      available: false,
    });
    await expect(
      collectActivityReport(adminActivityQuerySchema.parse({ source: "analytics" })),
    ).rejects.toMatchObject({ status: 503 });
  });
  it("rejects oversized reports instead of silently dropping records", async () => {
    vi.mocked(getAdminActivity).mockResolvedValue({
      items: Array.from({ length: 1000 }, () => item),
      nextCursor: "more",
    });
    await expect(collectActivityReport(adminActivityQuerySchema.parse({}))).rejects.toMatchObject({
      status: 413,
    });
  });
  it("checks the admin role before fetching any report data", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("Forbidden"));
    await expect(collectActivityReport(adminActivityQuerySchema.parse({}))).rejects.toThrow(
      "Forbidden",
    );
    expect(getAdminActivity).not.toHaveBeenCalled();
  });
});
