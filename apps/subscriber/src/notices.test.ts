import { describe, expect, it, vi } from "vitest";
import { readNoticeConfig, runNoticeLoop } from "./notices";

const configured = {
  APP_URL: "https://ggg.example",
  STELLAR_NETWORK: "testnet",
  GMAIL_USER: "sender@gmail.com",
  GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
  NOTICE_ALLOWLIST: "a@gmail.com",
};

describe("readNoticeConfig (#445)", () => {
  it("reads a complete configuration", () => {
    expect(readNoticeConfig(configured)).toEqual({
      appUrl: "https://ggg.example",
      network: "testnet",
      user: "sender@gmail.com",
      pass: "abcdefghijklmnop",
      allowlist: new Set(["a@gmail.com"]),
      intervalMs: 15_000,
    });
  });

  it("turns sending off, without throwing, when no recipient is allowed", () => {
    expect(readNoticeConfig({ ...configured, NOTICE_ALLOWLIST: "" })).toEqual({
      disabled: "NOTICE_ALLOWLIST is empty",
    });
  });

  it("turns sending off on bad settings, naming the variable but never its value", () => {
    const result = readNoticeConfig({ ...configured, GMAIL_APP_PASSWORD: "hunter2" });
    expect(result).toEqual({ disabled: "check GMAIL_APP_PASSWORD" });
  });
});

describe("runNoticeLoop (#445)", () => {
  it("survives a failing send and keeps going until stopped", async () => {
    let turns = 0;
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error("smtp down for private@gmail.com"))
      .mockResolvedValue({ sent: 1, retrying: 0, failed: 0, skipped: 0 });
    const log = vi.fn();
    await expect(
      runNoticeLoop({
        running: () => turns++ < 3,
        send,
        intervalMs: 0,
        log,
      }),
    ).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private@gmail.com");
  });
});
