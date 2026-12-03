import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  request: vi.fn(),
  after: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://beta.app.ggg.quest" } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/server/services/password-reset", () => ({ requestPasswordReset: mocks.request }));
import { POST } from "./route";

const GENERIC =
  "If that account has a verified email, we've sent it a reset link. Check your inbox and spam folder. The link expires in 30 minutes.";

function post(body: unknown, origin = "https://beta.app.ggg.quest") {
  return new Request("https://beta.app.ggg.quest/api/auth/password-reset/request", {
    method: "POST",
    headers: { origin, "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify(body),
  });
}
/** Runs the work the route scheduled with after(), as Next does once the response is sent. */
async function runScheduled() {
  for (const [task] of mocks.after.mock.calls) await (task as () => Promise<void>)();
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.limit.mockResolvedValue({ ok: true, remaining: 9 });
  mocks.request.mockResolvedValue(undefined);
});

describe("POST /api/auth/password-reset/request (#433)", () => {
  it("answers generically and sends the reset after the response", async () => {
    const res = await POST(post({ identifier: " org_1 " }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).data).toEqual({ message: GENERIC });
    expect(mocks.request).not.toHaveBeenCalled();
    await runScheduled();
    expect(mocks.request).toHaveBeenCalledWith("org_1");
  });

  it("gives the same response when the account doesn't exist", async () => {
    const known = await (await POST(post({ identifier: "org_1" }))).json();
    const unknown = await (await POST(post({ identifier: "nobody@gmail.com" }))).json();
    expect(unknown).toEqual(known);
  });

  it("never surfaces a delivery failure to the caller", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.request.mockRejectedValue(new Error("smtp password=secret"));
    const res = await POST(post({ identifier: "org_1" }));
    expect(res.status).toBe(200);
    await expect(runScheduled()).resolves.toBeUndefined();
    expect(JSON.stringify(spy.mock.calls)).not.toContain("secret");
    spy.mockRestore();
  });

  it("throttles per IP with the generic throttle message", async () => {
    mocks.limit.mockResolvedValue({ ok: false, remaining: 0 });
    const res = await POST(post({ identifier: "org_1" }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toBe(
      "Too many requests. Please wait before trying again.",
    );
    expect(mocks.limit.mock.calls[0]?.[0]).toMatch(/^password-reset:request:ip:[a-f0-9]{64}$/);
    expect(mocks.limit.mock.calls[0]?.[0]).not.toContain("203.0.113.9");
    expect(mocks.limit.mock.calls[0]?.[1]).toEqual({ limit: 10, windowSec: 3600 });
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("fails closed when the limiter is unavailable", async () => {
    mocks.limit.mockRejectedValue(new Error("redis down"));
    const res = await POST(post({ identifier: "org_1" }));
    expect(res.status).toBe(503);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const res = await POST(post({ identifier: "org_1" }, "https://evil.example"));
    expect(res.status).toBe(403);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("rejects a missing identifier", async () => {
    expect((await POST(post({}))).status).toBe(400);
    expect(mocks.after).not.toHaveBeenCalled();
  });
});
