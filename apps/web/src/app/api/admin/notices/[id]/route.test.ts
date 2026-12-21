import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), origin: vi.fn(), limit: vi.fn(), act: vi.fn() }));
vi.mock("@/lib/auth-guards", () => ({
  requireUser: mocks.user,
  AuthError: class AuthError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/lib/csrf", () => ({
  assertSameOrigin: mocks.origin,
  CsrfError: class CsrfError extends Error {},
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limit }));
vi.mock("@/server/services/notice-review", () => ({ actOnNotice: mocks.act }));
import { AuthError } from "@/lib/auth-guards";
import { CsrfError } from "@/lib/csrf";
import { POST } from "./route";

const post = (body: unknown) =>
  POST(
    new Request("http://localhost:3000/api/admin/notices/n1", {
      method: "POST",
      body: JSON.stringify(body),
    }) as Parameters<typeof POST>[0],
    { params: Promise.resolve({ id: "n1" }) },
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: "u1", username: "root_admin", role: "ADMIN" });
  mocks.limit.mockResolvedValue({ ok: true });
  mocks.act.mockResolvedValue(true);
});

describe("POST /api/admin/notices/[id] (#445)", () => {
  it.each(["review", "retry", "received"])("applies %s as the signed-in admin", async (action) => {
    expect((await post({ action })).status).toBe(200);
    expect(mocks.act).toHaveBeenCalledWith("n1", action, "root_admin");
  });

  it("answers 409 when the notice is not in a state that allows the action", async () => {
    mocks.act.mockResolvedValue(false);
    expect((await post({ action: "retry" })).status).toBe(409);
  });

  it("rejects an unknown action", async () => {
    expect((await post({ action: "delete" })).status).toBe(400);
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it.each([401, 403])("refuses a caller who is not an admin (%i)", async (status) => {
    mocks.user.mockRejectedValue(new AuthError("no", status));
    expect((await post({ action: "retry" })).status).toBe(status);
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it("refuses a cross-origin request", async () => {
    mocks.origin.mockImplementation(() => {
      throw new CsrfError();
    });
    expect((await post({ action: "retry" })).status).toBe(403);
    expect(mocks.act).not.toHaveBeenCalled();
  });
});
