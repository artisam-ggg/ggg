import { describe, expect, it } from "vitest";
import { EMAIL_RESEND_COOLDOWN_SEC, RATE_LIMITS } from "./rate-limit-policies";

describe("rate-limit policies", () => {
  it("uses the raised email-verification limits", () => {
    expect(RATE_LIMITS.emailVerificationSendIp).toEqual({ limit: 100, windowSec: 3600 });
    expect(RATE_LIMITS.emailVerificationConfirmIp).toEqual({ limit: 300, windowSec: 3600 });
    expect(RATE_LIMITS.emailVerificationRecipient).toEqual({ limit: 20, windowSec: 3600 });
    expect(EMAIL_RESEND_COOLDOWN_SEC).toBe(30);
  });

  it("defines Month 2 recovery and enrollment limits stricter per account than per IP", () => {
    expect(RATE_LIMITS.passwordResetRequestAccount.limit).toBeLessThan(
      RATE_LIMITS.passwordResetRequestIp.limit,
    );
    expect(RATE_LIMITS.passwordResetConfirmIp).toBeDefined();
    expect(RATE_LIMITS.organizerEmailEnrollment).toBeDefined();
    expect(RATE_LIMITS.registerUsername.limit).toBeLessThan(RATE_LIMITS.registerIp.limit);
    expect(RATE_LIMITS.emailVerificationWallet).toEqual({ limit: 20, windowSec: 3600 });
  });

  it("uses positive whole-number limits and windows", () => {
    for (const [name, policy] of Object.entries(RATE_LIMITS)) {
      expect(Number.isInteger(policy.limit) && policy.limit > 0, name).toBe(true);
      expect(Number.isInteger(policy.windowSec) && policy.windowSec > 0, name).toBe(true);
    }
  });
});
