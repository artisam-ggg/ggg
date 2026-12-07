import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth-guards", () => ({
  requireUser: vi.fn(),
  AuthError: class extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/server/services/admin-reports", () => ({
  collectActivityReport: vi.fn(),
  ReportError: class extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/server/reports/activity-report", () => ({
  createActivityPdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
  createActivityXlsx: vi.fn(async () => new Uint8Array([80, 75])),
}));
import { requireUser, AuthError } from "@/lib/auth-guards";
import { rateLimit } from "@/lib/rate-limit";
import { collectActivityReport } from "@/server/services/admin-reports";
import {
  createActivityPdf,
  createActivityXlsx,
  type ActivityReport,
} from "@/server/reports/activity-report";
import { GET } from "./route";
const req = (query = "format=pdf&source=wallets") =>
  new Request(`http://localhost:3000/api/admin/reports/export?${query}`);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
  vi.mocked(rateLimit).mockResolvedValue({ ok: true, remaining: 4 });
  vi.mocked(collectActivityReport).mockResolvedValue({
    source: "wallets",
    search: "",
    days: 30,
    generatedAt: "2026-10-23T00:00:00Z",
    items: [],
  });
});
describe("private report export endpoint", () => {
  it.each([401, 403])(
    "denies unauthorized download (%s) without fetching report data",
    async (status) => {
      vi.mocked(requireUser).mockRejectedValue(new AuthError("Denied", status));
      const response = await GET(req());
      expect(response.status).toBe(status);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(collectActivityReport).not.toHaveBeenCalled();
    },
  );
  it.each(["pdf", "xlsx"])("downloads an admin-only %s attachment", async (format) => {
    const response = await GET(req(`format=${format}&source=wallets`));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain(`.${format}"`);
    expect(response.headers.get("Cache-Control")).toContain("private, no-store");
    expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
  });
  it.each(["pdf", "xlsx"])(
    "passes the selected filters and complete report to %s",
    async (format) => {
      const report: ActivityReport = {
        source: "analytics",
        search: "Player & Cup",
        days: 7,
        generatedAt: "2026-10-23T00:00:00Z",
        items: [
          {
            id: "filtered-record",
            timestamp: "2026-10-22T10:20:30Z",
            activity: "wallet_connected",
            walletAddress: "GPLAYER",
            role: "PLAYER",
            username: "Player & Cup",
            email: null,
            contactNumber: null,
            status: "TRACKED",
            tournamentId: null,
            tournamentName: null,
            txHash: null,
            details: "Filtered details",
          },
        ],
      };
      vi.mocked(collectActivityReport).mockResolvedValue(report);
      const response = await GET(
        req(
          `format=${format}&source=analytics&search=Player%20%26%20Cup&days=7&startDate=2026-10-01&endDate=2026-10-23&role=PLAYER&role=REFEREE&status=REPORTED&activity=wallet_connected`,
        ),
      );
      expect(response.status).toBe(200);
      expect(collectActivityReport).toHaveBeenCalledWith(
        expect.objectContaining({
          source: "analytics",
          search: report.search,
          days: 7,
          startDate: "2026-10-01",
          endDate: "2026-10-23",
          role: ["PLAYER", "REFEREE"],
          status: ["REPORTED"],
          activity: ["wallet_connected"],
        }),
      );
      const renderer = format === "pdf" ? createActivityPdf : createActivityXlsx;
      expect(renderer).toHaveBeenCalledWith(report);
    },
  );
  it("rejects unknown formats", async () => {
    expect((await GET(req("format=csv"))).status).toBe(400);
    expect(collectActivityReport).not.toHaveBeenCalled();
  });
  it("rate limits report generation", async () => {
    vi.mocked(rateLimit).mockResolvedValue({ ok: false, remaining: 0 });
    expect((await GET(req())).status).toBe(429);
    expect(collectActivityReport).not.toHaveBeenCalled();
  });
  it("does not expose internal errors", async () => {
    vi.mocked(collectActivityReport).mockRejectedValue(new Error("private database URL and SQL"));
    const response = await GET(req());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/database|SQL/);
  });
});
