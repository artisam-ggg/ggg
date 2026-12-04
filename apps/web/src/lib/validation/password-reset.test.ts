import { describe, expect, it } from "vitest";
import { passwordResetConfirmSchema, passwordResetRequestSchema } from "./password-reset";

describe("password reset validation (#433)", () => {
  it("accepts a username or an email and trims it", () => {
    expect(passwordResetRequestSchema.parse({ identifier: "  org_1 " })).toEqual({
      identifier: "org_1",
    });
    expect(passwordResetRequestSchema.parse({ identifier: "Org@Gmail.com" }).identifier).toBe(
      "Org@Gmail.com",
    );
  });

  it("rejects an empty or oversized identifier", () => {
    expect(passwordResetRequestSchema.safeParse({ identifier: " " }).success).toBe(false);
    expect(passwordResetRequestSchema.safeParse({ identifier: "a".repeat(255) }).success).toBe(
      false,
    );
  });

  it("enforces the existing password policy on the new password", () => {
    const token = "a".repeat(64);
    expect(passwordResetConfirmSchema.safeParse({ token, password: "short" }).success).toBe(false);
    expect(passwordResetConfirmSchema.safeParse({ token, password: "x".repeat(201) }).success).toBe(
      false,
    );
    expect(passwordResetConfirmSchema.safeParse({ token, password: "long-enough-1" }).success).toBe(
      true,
    );
  });

  it("only accepts a 64-hex reset token", () => {
    const password = "long-enough-1";
    expect(passwordResetConfirmSchema.safeParse({ token: "zz", password }).success).toBe(false);
    expect(passwordResetConfirmSchema.safeParse({ token: "A".repeat(64), password }).success).toBe(
      false,
    );
  });
});
