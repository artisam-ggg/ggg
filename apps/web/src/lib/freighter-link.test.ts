import { afterEach, describe, expect, it, vi } from "vitest";
import { freighterDeepLink, freighterRequestDeepLink, isMobileBrowser } from "./freighter-link";

describe("Freighter mobile links", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it.each([
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    "Mozilla/5.0 (Linux; Android 15)",
  ])("detects a mobile browser: %s", (agent) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
    expect(isMobileBrowser()).toBe(true);
  });
  it("detects iPadOS when requesting a desktop site", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
      maxTouchPoints: 5,
    });
    expect(isMobileBrowser()).toBe(true);
  });
  it("keeps desktop browsers on the extension path", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    );
    expect(isMobileBrowser()).toBe(false);
  });
  it("encodes all pairing URI parameters inside Freighter's uri parameter", () => {
    const uri = "wc:topic@2?symKey=secret&relay-protocol=irn";
    expect(new URL(freighterDeepLink(uri)).searchParams.get("uri")).toBe(uri);
  });
  it("links a published signing request to its session without starting a new pairing", () => {
    const link = new URL(freighterRequestDeepLink("session/topic&value", 12345));
    expect(link.protocol).toBe("freighterwallet:");
    expect(link.hostname).toBe("wc");
    expect(link.searchParams.get("requestId")).toBe("12345");
    expect(link.searchParams.get("sessionTopic")).toBe("session/topic&value");
    expect(link.searchParams.has("uri")).toBe(false);
  });
  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid request IDs: %s",
    (id) => {
      expect(() => freighterRequestDeepLink("session", id)).toThrow();
    },
  );
});
