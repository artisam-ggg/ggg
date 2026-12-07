import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  limit: vi.fn(),
  save: vi.fn(),
  status: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://beta.app.ggg.quest" } }));
vi.mock("@/lib/auth-guards", () => ({
  getCurrentUser: mocks.user,
  hasRole: (role: string, required: string) => role === required || role === "ADMIN",
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
vi.mock("@/server/services/email-verification", () => ({
  THROTTLED_MESSAGE: "Too many requests. Please wait before trying again.",
  verificationTokenHash: (v: string) => `h(${v})`,
  EmailVerificationError: class EmailVerificationError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly status = 400,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/server/services/organizer-email", () => ({
  saveVerifiedOrganizerEmail: mocks.save,
  getOrganizerEmailStatus: mocks.status,
}));
import { GET, PUT } from "./route";
import { EmailVerificationError } from "@/server/services/email-verification";

const token = "d".repeat(64);
function put(body: unknown, origin = "https://beta.app.ggg.quest") {
  return new Request("https://beta.app.ggg.quest/api/auth/me/email", {
    method: "PUT",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: "u1", username: "org", role: "ORGANIZER" });
  mocks.limit.mockResolvedValue({ ok: true, remaining: 4 });
  mocks.save.mockResolvedValue({ email: "org@gmail.com", emailVerifiedAt: "2026-12-05T00:00:00Z" });
});

describe("PUT /api/auth/me/email (#432)", () => {
  it("saves a verified email for the session account", async () => {
    const res = await PUT(put({ email: "Org@gmail.com", emailVerificationToken: token }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.save).toHaveBeenCalledWith("u1", "org@gmail.com", token);
  });

  it("requires a session", async () => {
    mocks.user.mockResolvedValue(null);
    expect((await PUT(put({ email: "org@gmail.com", emailVerificationToken: token }))).status).toBe(
      401,
    );
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const res = await PUT(
      put({ email: "org@gmail.com", emailVerificationToken: token }, "https://evil.example"),
    );
    expect(res.status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("rate-limits per account with the generic throttle response", async () => {
    mocks.limit.mockResolvedValue({ ok: false, remaining: 0 });
    const res = await PUT(put({ email: "org@gmail.com", emailVerificationToken: token }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.message).toBe(
      "Too many requests. Please wait before trying again.",
    );
    expect(mocks.limit.mock.calls[0]?.[0]).toBe("organizer-email:save:h(u1)");
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("refuses an email without a verification proof", async () => {
    expect((await PUT(put({ email: "org@gmail.com" }))).status).toBe(400);
    expect(
      (await PUT(put({ email: "org@example.com", emailVerificationToken: token }))).status,
    ).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("passes verification failures through as their generic codes", async () => {
    mocks.save.mockRejectedValue(
      new EmailVerificationError("EMAIL_UNAVAILABLE", "Try a different address.", 409),
    );
    const res = await PUT(put({ email: "org@gmail.com", emailVerificationToken: token }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("EMAIL_UNAVAILABLE");
  });

  it("hides unexpected errors", async () => {
    mocks.save.mockRejectedValue(new Error("database password=secret"));
    const res = await PUT(put({ email: "org@gmail.com", emailVerificationToken: token }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});

describe("GET /api/auth/me/email", () => {
  it("returns the session account's email status", async () => {
    mocks.status.mockResolvedValue({ email: null, emailVerifiedAt: null });
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ email: null, emailVerifiedAt: null });
    expect(mocks.status).toHaveBeenCalledWith("u1");
  });

  it("requires a session", async () => {
    mocks.user.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });
});
