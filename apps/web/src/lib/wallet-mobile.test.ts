import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { client, init, openFreighter } = vi.hoisted(() => ({
  client: {
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    request: vi.fn(),
    disconnect: vi.fn(),
    session: { get: vi.fn() },
    core: { pairing: { disconnect: vi.fn() } },
  },
  init: vi.fn(),
  openFreighter: vi.fn(),
}));
vi.mock("@walletconnect/sign-client", () => ({ default: { init } }));
vi.mock("@/lib/freighter-link", async (original) => ({
  ...(await original<typeof import("./freighter-link")>()),
  openFreighter,
}));

const PASS = "Test SDF Network ; September 2015";
const PUBLIC = "Public Global Stellar Network ; September 2015";
const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const URI = "wc:pairing-topic@2?relay-protocol=irn&symKey=abc";
function session(chain = "stellar:testnet", address = ADDRESS) {
  return {
    topic: "session-topic",
    expiry: Date.now() / 1000 + 3600,
    namespaces: { stellar: { accounts: [`${chain}:${address}`], methods: ["stellar_signXDR"] } },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function emit(name: string, data: unknown) {
  const handler = client.on.mock.calls.findLast(([event]) => event === name)?.[1];
  expect(handler).toBeTypeOf("function");
  handler(data);
}
function emitRequestSent(overrides: Record<string, unknown> = {}) {
  const params = client.request.mock.calls.at(-1)?.[0];
  emit("session_request_sent", { ...params, id: 12345, ...overrides });
}

describe("Freighter Mobile", () => {
  // Compile the lazy module outside individual test deadlines on cold CI workers.
  beforeAll(async () => {
    await import("./wallet-mobile");
  }, 20_000);

  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.stubEnv("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID", "a".repeat(32));
    init.mockResolvedValue(client);
    client.connect.mockResolvedValue({ uri: URI, approval: async () => session() });
    client.session.get.mockImplementation(() => session());
    client.request.mockResolvedValue({ signedXDR: "SIGNED" });
    client.disconnect.mockResolvedValue(undefined);
    client.core.pairing.disconnect.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("prepares a user-tappable pairing link before any app navigation", async () => {
    const approval = deferred<ReturnType<typeof session>>();
    client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
    const mobile = await import("./wallet-mobile");
    const pending = mobile.ensureMobileWallet(PASS);
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("connect"));
    expect(client.connect).toHaveBeenCalledWith({
      requiredNamespaces: {
        stellar: {
          chains: ["stellar:testnet"],
          methods: ["stellar_signXDR"],
          events: ["accountsChanged"],
        },
      },
    });
    expect(mobile.getMobileWalletPrompt()?.href).toBe(
      `freighterwallet://wc-redirect/wc?uri=${encodeURIComponent(URI)}`,
    );
    expect(openFreighter).not.toHaveBeenCalled();
    expect(client.request).not.toHaveBeenCalled();
    approval.resolve(session());
    expect(await pending).toBe(ADDRESS);
    expect(mobile.getMobileWalletPrompt()).toBeNull();
    expect(init.mock.calls[0]?.[0]).toMatchObject({ metadata: { url: window.location.origin } });
  });

  it("supports public network connections", async () => {
    client.connect.mockResolvedValue({ uri: URI, approval: async () => session("stellar:pubnet") });
    const mobile = await import("./wallet-mobile");
    expect(await mobile.ensureMobileWallet(PUBLIC)).toBe(ADDRESS);
    expect(client.connect.mock.calls[0]?.[0].requiredNamespaces.stellar.chains).toEqual([
      "stellar:pubnet",
    ]);
  });

  it.each(["", "invalid"])("fails clearly when the project ID is unconfigured: %j", async (id) => {
    vi.stubEnv("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID", id);
    const mobile = await import("./wallet-mobile");
    await expect(mobile.ensureMobileWallet(PASS)).rejects.toThrow(/not configured/);
    expect(init).not.toHaveBeenCalled();
    expect(openFreighter).not.toHaveBeenCalled();
  });

  it("does not route unsupported networks to a mobile wallet", async () => {
    const mobile = await import("./wallet-mobile");
    await expect(mobile.ensureMobileWallet("custom")).rejects.toThrow(/supports Stellar/);
    expect(init).not.toHaveBeenCalled();
  });

  it("retries initialization after a relay failure", async () => {
    init.mockRejectedValueOnce(new Error("relay unavailable"));
    const mobile = await import("./wallet-mobile");
    await expect(mobile.ensureMobileWallet(PASS)).rejects.toThrow(/Check your connection/);
    expect(await mobile.ensureMobileWallet(PASS)).toBe(ADDRESS);
    expect(init).toHaveBeenCalledTimes(2);
  });

  it("handles wallet-side connection rejection and allows another attempt", async () => {
    client.connect.mockResolvedValueOnce({
      uri: URI,
      approval: async () => {
        throw { code: 5000, message: "User rejected" };
      },
    });
    const mobile = await import("./wallet-mobile");
    await expect(mobile.ensureMobileWallet(PASS)).rejects.toThrow(/connection was not approved/);
    expect(mobile.getMobileWalletPrompt()).toBeNull();
    expect(await mobile.ensureMobileWallet(PASS)).toBe(ADDRESS);
  });

  it("handles wallet-side signing rejection without returning a signed transaction", async () => {
    client.request.mockRejectedValueOnce({ code: 5000, message: "User rejected" });
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    await expect(mobile.signMobileTransaction("U", PASS, ADDRESS)).rejects.toThrow(
      /Nothing was submitted/,
    );
    expect(mobile.getMobileWalletPrompt()).toBeNull();
  });

  it("rejects a missing pairing URI and closes the unusable session", async () => {
    client.connect.mockResolvedValueOnce({ approval: async () => session() });
    const mobile = await import("./wallet-mobile");
    await expect(mobile.ensureMobileWallet(PASS)).rejects.toThrow(/Could not open Freighter/);
    expect(openFreighter).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(client.disconnect).toHaveBeenCalledOnce());
  });

  it.each([
    ["wrong network", () => session("stellar:pubnet"), /Wrong network/],
    ["invalid address", () => session("stellar:testnet", "G_INVALID"), /invalid Stellar address/],
    ["expired", () => ({ ...session(), expiry: 0 }), /expired/],
    [
      "missing signing permission",
      () => ({
        ...session(),
        namespaces: { stellar: { accounts: [`stellar:testnet:${ADDRESS}`], methods: [] } },
      }),
      /did not approve transaction signing/,
    ],
  ] as const)("rejects a %s session", async (_, build, message) => {
    client.connect.mockResolvedValue({ uri: URI, approval: async () => build() });
    const mobile = await import("./wallet-mobile");
    await expect(mobile.ensureMobileWallet(PASS)).rejects.toThrow(message);
    expect(client.disconnect).toHaveBeenCalled();
  });

  it("reuses the live SDK session and serializes simultaneous connection attempts", async () => {
    const approval = deferred<ReturnType<typeof session>>();
    client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
    const mobile = await import("./wallet-mobile");
    const first = mobile.ensureMobileWallet(PASS);
    const second = mobile.ensureMobileWallet(PASS);
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("connect"));
    approval.resolve(session());
    expect(await Promise.all([first, second])).toEqual([ADDRESS, ADDRESS]);
    expect(await mobile.ensureMobileWallet(PASS)).toBe(ADDRESS);
    expect(client.connect).toHaveBeenCalledOnce();
  });

  it("keeps the connection link ready for a direct user gesture after asynchronous setup", async () => {
    const approval = deferred<ReturnType<typeof session>>();
    client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
    const mobile = await import("./wallet-mobile");
    const pending = mobile.ensureMobileWallet(PASS);
    await vi.waitFor(() =>
      expect(mobile.getMobileWalletPrompt()?.href).toContain(
        "freighterwallet://wc-redirect/wc?uri=",
      ),
    );
    approval.resolve(session());
    expect(await pending).toBe(ADDRESS);
  });

  it("cancels promptly and disconnects a late connection approval", async () => {
    const approval = deferred<ReturnType<typeof session>>();
    client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
    const mobile = await import("./wallet-mobile");
    const pending = mobile.ensureMobileWallet(PASS);
    const rejected = expect(pending).rejects.toThrow(/connection cancelled/);
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()).not.toBeNull());
    mobile.getMobileWalletPrompt()?.cancel();
    await rejected;
    expect(mobile.getMobileWalletPrompt()).toBeNull();
    expect(client.core.pairing.disconnect).toHaveBeenCalledWith({ topic: "pairing-topic" });
    approval.resolve(session());
    await vi.waitFor(() => expect(client.disconnect).toHaveBeenCalledOnce());
  });

  it("times out without accepting a late approval", async () => {
    const approval = deferred<ReturnType<typeof session>>();
    client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
    const mobile = await import("./wallet-mobile");
    vi.useFakeTimers();
    const pending = mobile.ensureMobileWallet(PASS);
    const rejected = expect(pending).rejects.toThrow(/did not respond/);
    await vi.advanceTimersByTimeAsync(120_001);
    await rejected;
    expect(mobile.getMobileWalletPrompt()).toBeNull();
    approval.resolve(session());
    await vi.advanceTimersByTimeAsync(0);
    expect(client.disconnect).toHaveBeenCalledOnce();
  });

  it("automatically opens the matching signing request only after publication", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Safari");
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    openFreighter.mockClear();
    const pending = mobile.signMobileTransaction("UNSIGNED", PASS, ADDRESS);
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("sign"));
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledOnce());
    expect(mobile.getMobileWalletPrompt()?.href).toBeNull();
    expect(openFreighter).not.toHaveBeenCalled();
    emitRequestSent();
    expect(mobile.getMobileWalletPrompt()?.href).toBe(
      "freighterwallet://wc-redirect/wc?requestId=12345&sessionTopic=session-topic",
    );
    expect(openFreighter).toHaveBeenCalledExactlyOnceWith(
      "freighterwallet://wc-redirect/wc?requestId=12345&sessionTopic=session-topic",
    );
    signed.resolve({ signedXDR: "SIGNED" });
    expect(await pending).toBe("SIGNED");
    expect(client.request).toHaveBeenCalledWith({
      topic: "session-topic",
      chainId: "stellar:testnet",
      request: { method: "stellar_signXDR", params: { xdr: "UNSIGNED" } },
    });
    expect(client.off).toHaveBeenCalledWith("session_request_sent", expect.any(Function));
  });

  it("does not miss a publication emitted synchronously when the SDK request starts", async () => {
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockImplementation((params) => {
      emit("session_request_sent", { ...params, id: 4321 });
      return signed.promise;
    });
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS);
    await vi.waitFor(() =>
      expect(mobile.getMobileWalletPrompt()?.href).toContain("requestId=4321"),
    );
    signed.resolve({ signedXDR: "SIGNED" });
    expect(await pending).toBe("SIGNED");
  });

  it("delivers a desktop signing request to the phone without navigating the desktop browser", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Desktop Chrome");
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS);
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledOnce());
    emitRequestSent();
    expect(openFreighter).not.toHaveBeenCalled();
    signed.resolve({ signedXDR: "SIGNED" });
    expect(await pending).toBe("SIGNED");
  });

  it("ignores publications for another request, chain, or session", async () => {
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS);
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledOnce());
    emitRequestSent({ request: { method: "stellar_signXDR", params: { xdr: "U" } } });
    emitRequestSent({ topic: "another-session" });
    emitRequestSent({ chainId: "stellar:pubnet" });
    emitRequestSent({ id: Number.NaN });
    expect(mobile.getMobileWalletPrompt()?.href).toBeNull();
    emitRequestSent();
    expect(mobile.getMobileWalletPrompt()?.href).toContain("requestId=12345");
    signed.resolve({ signedXDR: "SIGNED" });
    expect(await pending).toBe("SIGNED");
  });

  it("returns the approved address while the player stays in Freighter so the join can continue", async () => {
    let visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility as DocumentVisibilityState,
    );
    const approval = deferred<ReturnType<typeof session>>();
    client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
    const mobile = await import("./wallet-mobile");
    const connected = vi.fn();
    const pending = mobile.ensureMobileWallet(PASS).then((address) => {
      connected(address);
      return address;
    });
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("connect"));
    expect(mobile.getMobileWalletPrompt()?.pairingUri).toBe(URI);
    visibility = "hidden";
    approval.resolve(session());
    expect(await pending).toBe(ADDRESS);
    expect(connected).toHaveBeenCalledExactlyOnceWith(ADDRESS);
    expect(visibility).toBe("hidden");
  });

  it("publishes while Freighter is foregrounded and waits for return only after signing", async () => {
    let visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility as DocumentVisibilityState,
    );
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    openFreighter.mockClear();
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    visibility = "hidden";
    const approved = vi.fn();
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS).then((xdr) => {
      approved(xdr);
      return xdr;
    });
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("sign"));
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledOnce());
    emitRequestSent();
    expect(mobile.getMobileWalletPrompt()?.href).toContain("requestId=12345");
    expect(openFreighter).not.toHaveBeenCalled();
    signed.resolve({ signedXDR: "SIGNED" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(approved).not.toHaveBeenCalled();
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await pending).toBe("SIGNED");
  });

  it("retains the review link if the browser blocks automatic signing handoff", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Safari");
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    openFreighter.mockImplementation(() => {
      throw new Error("Browser blocked automatic navigation");
    });
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS);
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledOnce());
    emitRequestSent();
    expect(mobile.getMobileWalletPrompt()?.href).toContain("requestId=12345");
    signed.resolve({ signedXDR: "SIGNED" });
    expect(await pending).toBe("SIGNED");
  });

  it("retires an abandoned signing session and ignores its late publication on retry", async () => {
    client.request.mockReturnValue(new Promise(() => {}));
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const first = mobile.signMobileTransaction("U", PASS, ADDRESS);
    const rejected = expect(first).rejects.toThrow(/Nothing was submitted/);
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledOnce());
    const stale = { ...client.request.mock.calls[0]![0], id: 1 };
    mobile.getMobileWalletPrompt()?.cancel();
    await rejected;
    await vi.waitFor(() => expect(client.disconnect).toHaveBeenCalledOnce());
    await mobile.ensureMobileWallet(PASS);
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    const second = mobile.signMobileTransaction("U", PASS, ADDRESS);
    await vi.waitFor(() => expect(client.request).toHaveBeenCalledTimes(2));
    emit("session_request_sent", stale);
    expect(mobile.getMobileWalletPrompt()?.href).toBeNull();
    emitRequestSent();
    expect(mobile.getMobileWalletPrompt()?.href).toContain("requestId=12345");
    signed.resolve({ signedXDR: "SIGNED" });
    expect(await second).toBe("SIGNED");
  });

  it.each([{}, { signedXDR: "" }])("rejects malformed signatures: %j", async (result) => {
    client.request.mockResolvedValue(result);
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    await expect(mobile.signMobileTransaction("U", PASS, ADDRESS)).rejects.toThrow(
      /invalid signed transaction/,
    );
  });

  it("ignores a signature returned after cancellation", async () => {
    const signed = deferred<{ signedXDR: string }>();
    client.request.mockReturnValue(signed.promise);
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS);
    const rejected = expect(pending).rejects.toThrow(/Nothing was submitted/);
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("sign"));
    mobile.getMobileWalletPrompt()?.cancel();
    await rejected;
    signed.resolve({ signedXDR: "LATE" });
    expect(mobile.getMobileWalletPrompt()).toBeNull();
  });

  it.each(["session_delete", "session_expire", "session_update"])(
    "invalidates the connected UI on %s",
    async (event) => {
      const mobile = await import("./wallet-mobile");
      await mobile.ensureMobileWallet(PASS);
      const invalidated = vi.fn();
      mobile.subscribeMobileWalletInvalidation(invalidated);
      emit(event, { topic: "unrelated" });
      expect(invalidated).not.toHaveBeenCalled();
      emit(event, { topic: "session-topic" });
      expect(invalidated).toHaveBeenCalledOnce();
    },
  );

  it("cancels pending signing when the wallet changes accounts", async () => {
    client.request.mockReturnValue(new Promise(() => {}));
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const pending = mobile.signMobileTransaction("U", PASS, ADDRESS);
    const rejected = expect(pending).rejects.toThrow(/Nothing was submitted/);
    await vi.waitFor(() => expect(mobile.getMobileWalletPrompt()?.kind).toBe("sign"));
    emit("session_event", {
      topic: "session-topic",
      params: { event: { name: "accountsChanged" } },
    });
    await rejected;
  });

  it("disconnects locally even when the relay rejects disconnection", async () => {
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    client.disconnect.mockRejectedValueOnce(new Error("offline"));
    await mobile.disconnectMobileWallet();
    await expect(mobile.signMobileTransaction("U", PASS, ADDRESS)).rejects.toThrow(
      /account changed/,
    );
    expect(client.request).not.toHaveBeenCalled();
  });

  it("keeps WalletConnect keys in memory without localStorage", async () => {
    const mobile = await import("./wallet-mobile");
    await mobile.ensureMobileWallet(PASS);
    const storage = init.mock.calls[0]?.[0].storage;
    const write = vi.spyOn(Storage.prototype, "setItem");
    await storage.setItem("protocol-key", { test: "value" });
    expect(await storage.getItem("protocol-key")).toEqual({ test: "value" });
    expect(await storage.getKeys()).toEqual(["protocol-key"]);
    await storage.removeItem("protocol-key");
    expect(await storage.getItem("protocol-key")).toBeUndefined();
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
