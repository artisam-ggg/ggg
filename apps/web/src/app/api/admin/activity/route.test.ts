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
vi.mock("@/lib/csrf", () => ({ assertSameOrigin: vi.fn(), CsrfError: class extends Error {} }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/server/services/admin-activity", () => ({ getAdminActivity: vi.fn() }));

import { requireUser, AuthError } from "@/lib/auth-guards";
import { getAdminActivity } from "@/server/services/admin-activity";
import { GET } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
  vi.mocked(getAdminActivity).mockResolvedValue({ items: [], nextCursor: null });
});
const request = (query = "") => new Request(`http://localhost:3000/api/admin/activity${query}`);

describe("GET /api/admin/activity", () => {
  it.each([401, 403])(
    "rejects unauthorized access (%s) before reading private data",
    async (status) => {
      vi.mocked(requireUser).mockRejectedValue(new AuthError("Denied", status));
      const response = await GET(request());
      expect(response.status).toBe(status);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(getAdminActivity).not.toHaveBeenCalled();
    },
  );
  it("returns a private, noncacheable success response", async () => {
    const response = await GET(request("?source=registrations&take=25"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("private, no-store");
    expect(response.headers.get("Vary")).toBe("Cookie");
    expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
    expect(await response.json()).toEqual({ ok: true, data: { items: [], nextCursor: null } });
  });
  it("preserves multiple selections and date filters", async () => {
    const response = await GET(
      request(
        "?source=events&role=PLAYER&role=REFEREE&status=CONFIRMED&activity=REGISTERED&activity=FINALIZED&startDate=2026-10-01&endDate=2026-10-23",
      ),
    );
    expect(response.status).toBe(200);
    expect(getAdminActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        role: ["PLAYER", "REFEREE"],
        status: ["CONFIRMED"],
        activity: ["REGISTERED", "FINALIZED"],
        startDate: "2026-10-01",
        endDate: "2026-10-23",
      }),
    );
  });
  it("rejects reversed dates before fetching private data", async () => {
    expect((await GET(request("?startDate=2026-10-24&endDate=2026-10-23"))).status).toBe(400);
    expect(getAdminActivity).not.toHaveBeenCalled();
  });
  it.each(["?source=secrets", "?take=101", "?days=0", "?source=analytics&cursor=bad"])(
    "validates %s",
    async (query) => {
      expect((await GET(request(query))).status).toBe(400);
      expect(getAdminActivity).not.toHaveBeenCalled();
    },
  );
  it("does not expose database errors", async () => {
    vi.mocked(getAdminActivity).mockRejectedValue(new Error("SQL passwordHash database URL"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/SQL|passwordHash|database URL/);
  });
});
