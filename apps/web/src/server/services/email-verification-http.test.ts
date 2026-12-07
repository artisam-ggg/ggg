import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://beta.app.ggg.quest" } }));
const getCurrentUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-guards", () => ({ getCurrentUser }));
vi.mock("./email-verification", () => ({
  verificationRateLimit: vi.fn(async () => {}),
  requestEmailVerification: vi.fn(async () => ({ challengeId: "id", resendAfter: 60 })),
  confirmEmailVerification: vi.fn(async () => ({ token: "a".repeat(64) })),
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
import { emailVerificationHandler } from "./email-verification-http";
import {
  requestEmailVerification,
  confirmEmailVerification,
  verificationRateLimit,
  EmailVerificationError,
} from "./email-verification";
const send = emailVerificationHandler("send");
const confirm = emailVerificationHandler("confirm");
const WALLET = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
function request(body: unknown, origin = "https://beta.app.ggg.quest") {
  return new Request("https://beta.app.ggg.quest/api/email-verification/request", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
beforeEach(() => vi.clearAllMocks());
describe("email verification endpoints", () => {
  it("bounds the streamed request body before parsing", async () => {
    expect((await send(request({ purpose: "signup", email: "a".repeat(3000) }))).status).toBe(400);
    expect(requestEmailVerification).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests before sending email", async () => {
    expect(
      (
        await send(
          request({ purpose: "signup", email: "player@gmail.com" }, "https://evil.example"),
        )
      ).status,
    ).toBe(403);
    expect(requestEmailVerification).not.toHaveBeenCalled();
  });
  it.each(["player@example.com", "player@gmail.com.evil.example", "invalid"])(
    "rejects unsupported email %s",
    async (email) => {
      expect((await send(request({ purpose: "signup", email }))).status).toBe(400);
      expect(requestEmailVerification).not.toHaveBeenCalled();
    },
  );
  it("normalizes Gmail case and whitespace", async () => {
    expect((await send(request({ purpose: "signup", email: "  Player@GMAIL.COM " }))).status).toBe(
      200,
    );
    expect(requestEmailVerification).toHaveBeenCalledWith({
      purpose: "signup",
      email: "player@gmail.com",
    });
  });
  it("requires tournament context for player verification", async () => {
    expect((await send(request({ purpose: "join", email: "player@gmail.com" }))).status).toBe(400);
    expect(requestEmailVerification).not.toHaveBeenCalled();
  });

  it("binds a player challenge to the tournament and selected wallet", async () => {
    expect(
      (
        await send(
          request({
            purpose: "join",
            email: "player@gmail.com",
            tournamentId: "t1",
            playerAddress: WALLET,
          }),
        )
      ).status,
    ).toBe(200);
    expect(requestEmailVerification).toHaveBeenCalledWith({
      purpose: "join",
      email: "player@gmail.com",
      tournamentId: "t1",
      playerAddress: WALLET,
    });
  });
  it("refuses a player challenge before a wallet is selected", async () => {
    expect(
      (await send(request({ purpose: "join", email: "player@gmail.com", tournamentId: "t1" })))
        .status,
    ).toBe(400);
    expect(requestEmailVerification).not.toHaveBeenCalled();
  });
  it("rejects malformed code inputs", async () => {
    expect((await confirm(request({ challengeId: "not-an-id", code: "123456" }))).status).toBe(400);
    expect(confirmEmailVerification).not.toHaveBeenCalled();
  });
  it("never caches verification proofs", async () => {
    const response = await confirm(
      request({ challengeId: "77ef88a5-e9ca-4e99-b4aa-cddfac73e010", code: "123456" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
  it("rejects send attempts when the limit is reached", async () => {
    vi.mocked(verificationRateLimit).mockRejectedValueOnce(
      new EmailVerificationError("TOO_MANY_REQUESTS", "Too many attempts", 429),
    );
    expect((await send(request({ purpose: "signup", email: "player@gmail.com" }))).status).toBe(
      429,
    );
    expect(requestEmailVerification).not.toHaveBeenCalled();
  });
  it("refuses organizer email enrollment without a session (#432)", async () => {
    getCurrentUser.mockResolvedValue(null);
    const res = await send(request({ purpose: "organizer-enrollment", email: "org@gmail.com" }));
    expect(res.status).toBe(401);
    expect(requestEmailVerification).not.toHaveBeenCalled();
  });
  it("binds organizer enrollment to the session account, not the body (#432)", async () => {
    getCurrentUser.mockResolvedValue({ id: "session-user", username: "org", role: "ORGANIZER" });
    const res = await send(
      request({ purpose: "organizer-enrollment", email: "org@gmail.com", userId: "someone-else" }),
    );
    expect(res.status).toBe(200);
    expect(requestEmailVerification).toHaveBeenCalledWith(
      { purpose: "organizer-enrollment", email: "org@gmail.com" },
      "session-user",
    );
  });
});
