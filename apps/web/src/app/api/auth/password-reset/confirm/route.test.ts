import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ limit: vi.fn(), reset: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://beta.app.ggg.quest" } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
vi.mock("@/server/services/password-reset", () => ({
  resetPassword: mocks.reset,
  PasswordResetError: class PasswordResetError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly status = 400,
    ) {
      super(message);
    }
  },
}));
import { POST } from "./route";
import { PasswordResetError } from "@/server/services/password-reset";

const token = "f".repeat(64);
function post(body: unknown, origin = "https://beta.app.ggg.quest") {
  return new Request("https://beta.app.ggg.quest/api/auth/password-reset/confirm", {
    method: "POST",
    headers: { origin, "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.limit.mockResolvedValue({ ok: true, remaining: 29 });
  mocks.reset.mockResolvedValue(undefined);
});

describe("POST /api/auth/password-reset/confirm (#433)", () => {
  it("resets the password from a valid token", async () => {
    const res = await POST(post({ token, password: "brand-new-password" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.reset).toHaveBeenCalledWith(token, "brand-new-password");
  });

  it("enforces the password policy before touching the token", async () => {
    const res = await POST(post({ token, password: "short" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toBe("Password must be at least 10 characters");
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("rejects a malformed token", async () => {
    expect((await POST(post({ token: "nope", password: "brand-new-password" }))).status).toBe(400);
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("returns the generic invalid-link error for expired or reused tokens", async () => {
    mocks.reset.mockRejectedValue(
      new PasswordResetError("INVALID_RESET_TOKEN", "This reset link is invalid.", 400),
    );
    const res = await POST(post({ token, password: "brand-new-password" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_RESET_TOKEN");
  });

  it("throttles per IP with the generic throttle message", async () => {
    mocks.limit.mockResolvedValue({ ok: false, remaining: 0 });
    const res = await POST(post({ token, password: "brand-new-password" }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toBe(
      "Too many requests. Please wait before trying again.",
    );
    expect(mocks.limit.mock.calls[0]?.[0]).toMatch(/^password-reset:confirm:ip:[a-f0-9]{64}$/);
    expect(mocks.limit.mock.calls[0]?.[1]).toEqual({ limit: 150, windowSec: 3600 });
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const res = await POST(post({ token, password: "brand-new-password" }, "https://evil.example"));
    expect(res.status).toBe(403);
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("hides unexpected errors such as a failed session revocation", async () => {
    mocks.reset.mockRejectedValue(new Error("redis password=secret"));
    const res = await POST(post({ token, password: "brand-new-password" }));
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});
