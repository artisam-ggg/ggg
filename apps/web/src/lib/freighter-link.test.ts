import { afterEach, describe, expect, it, vi } from "vitest";
import { freighterDeepLink, freighterRequestDeepLink, isMobileBrowser } from "./freighter-link";

// Freighter's production listing in the WalletConnect Explorer. Its native
// onDeepLink handler rejects URLs that do not contain this registered redirect.
const FREIGHTER_REGISTERED_REDIRECT = "freighterwallet://wc-redirect";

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
  it.each([
    ["Android Chrome", "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36", true],
    [
      "Android Brave",
      "Mozilla/5.0 (Linux; Android 15) Chrome/140.0.0.0 Mobile Safari/537.36",
      true,
    ],
    [
      "iPhone Safari",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18 Mobile Safari",
      false,
    ],
    [
      "iPad Safari",
      "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Version/18 Mobile Safari",
      false,
    ],
    [
      "Freighter Android WebView",
      "Mozilla/5.0 (Linux; Android 15; Pixel Build/ABC; wv) Version/4.0 Chrome/140 Mobile Safari",
      false,
    ],
  ])("targets Freighter's registered WalletConnect v2 handler on %s", (_name, agent, intent) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent as string);
    const uri = `wc:${"a".repeat(64)}@2?relay-protocol=irn&symKey=${"b".repeat(64)}&expiryTimestamp=2000000000`;
    const href = freighterDeepLink(uri);
    if (intent) {
      expect(href).toMatch(/^intent:\/\/wc-redirect\/wc\?uri=/);
      expect(href).toContain(
        "#Intent;scheme=freighterwallet;package=org.stellar.freighterwallet;end",
      );
    } else expect(href).toMatch(/^freighterwallet:\/\/wc-redirect\/wc\?uri=/);
    // Android resolves the explicit intent into the same native URL that iOS
    // receives. Match Freighter's registered-redirect guard before its URI parser.
    const native = href.replace(/^intent:/, "freighterwallet:").split("#Intent;")[0]!;
    expect(native).toContain(FREIGHTER_REGISTERED_REDIRECT);
    expect(new URL(native).pathname).toBe("/wc");
    const received = new URL(native).search.split("uri=")[1]!;
    expect(decodeURIComponent(received)).toBe(uri);
  });
  it.each(["", "javascript:alert(1)", "freighterwallet://", "wc:topic@1?key=value"])(
    "rejects a non-v2 pairing link: %s",
    (uri) => {
      expect(() => freighterDeepLink(uri)).toThrow();
    },
  );
  it("links a published signing request to its session without starting a new pairing", () => {
    const link = new URL(freighterRequestDeepLink("session/topic&value", 12345));
    expect(link.protocol).toBe("freighterwallet:");
    expect(link.hostname).toBe("wc-redirect");
    expect(link.pathname).toBe("/wc");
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
