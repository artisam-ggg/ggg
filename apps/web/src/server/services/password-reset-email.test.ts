import { beforeEach, describe, expect, it, vi } from "vitest";
const { createTransport, sendMail, deliverEmail } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  deliverEmail: vi.fn(),
}));
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("@/lib/env", () => ({
  env: { GMAIL_USER: "sender@gmail.com", GMAIL_APP_PASSWORD: "abcdefghijklmnop" },
}));
vi.mock("./email-delivery", () => ({ deliverEmail }));
import { sendPasswordResetEmail } from "./password-reset-email";

const url = `https://beta.app.ggg.quest/reset-password#token=${"a".repeat(64)}`;
beforeEach(() => {
  vi.resetAllMocks();
  createTransport.mockReturnValue({ sendMail });
  sendMail.mockResolvedValue({ accepted: ["org@gmail.com"] });
  deliverEmail.mockImplementation(async ({ send }) => send());
});

describe("password reset email (#433)", () => {
  it("is recorded as a PASSWORD_RESET delivery to the verified address", async () => {
    await sendPasswordResetEmail("org@gmail.com", url);
    expect(deliverEmail).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "PASSWORD_RESET", recipient: "org@gmail.com" }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "org@gmail.com",
        subject: "Reset your Good Game Guild password",
      }),
    );
  });

  it("carries the link, its expiry, and says it never touches wallets", async () => {
    await sendPasswordResetEmail("org@gmail.com", url);
    const { text } = sendMail.mock.calls[0]![0];
    expect(text).toContain(url);
    expect(text).toMatch(/30 minutes/);
    expect(text).toMatch(/signs you out everywhere/);
    expect(text).toMatch(/never changes your wallet/);
  });
});
