import { beforeEach, describe, expect, it, vi } from "vitest";
const { createTransport, sendMail, deliverEmail, env } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  deliverEmail: vi.fn(),
  env: {
    GMAIL_USER: "sender@gmail.com" as string | undefined,
    GMAIL_APP_PASSWORD: "test-app-password" as string | undefined,
  },
}));
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("@/lib/env", () => ({ env }));
vi.mock("./email-delivery", () => ({ deliverEmail }));
import { sendVerificationEmail, gmailTransport } from "./verification-email";
beforeEach(() => {
  vi.resetAllMocks();
  env.GMAIL_USER = "sender@gmail.com";
  env.GMAIL_APP_PASSWORD = "test-app-password";
  createTransport.mockReturnValue({ sendMail });
  sendMail.mockResolvedValue({ accepted: ["player@gmail.com"] });
  deliverEmail.mockImplementation(async ({ send }) => {
    const result = await send();
    if (!result.accepted.length) throw new Error("Email was not accepted for delivery");
    return { deliveryId: "delivery-1", providerMessageId: null };
  });
});
describe("Gmail verification delivery", () => {
  it("uses authenticated TLS SMTP and a plain verification email", async () => {
    await sendVerificationEmail("player@gmail.com", "123456", "join");
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: "sender@gmail.com", pass: "test-app-password" },
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "player@gmail.com", text: expect.stringContaining("123456") }),
    );
    expect(sendMail.mock.calls[0]?.[0].text).not.toContain(env.GMAIL_APP_PASSWORD);
  });
  it("fails when sender configuration is missing", () => {
    env.GMAIL_USER = undefined;
    expect(() => gmailTransport()).toThrow(/not configured/);
    expect(createTransport).not.toHaveBeenCalled();
  });
  it("records the send as a verification delivery for the recipient", async () => {
    await sendVerificationEmail("player@gmail.com", "123456", "join");
    expect(deliverEmail).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "VERIFICATION", recipient: "player@gmail.com" }),
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
  it("does not report rejected email as sent", async () => {
    sendMail.mockResolvedValue({ accepted: [] });
    await expect(sendVerificationEmail("player@gmail.com", "123456", "signup")).rejects.toThrow(
      /not accepted/,
    );
  });
});
