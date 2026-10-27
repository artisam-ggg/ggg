import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/freighter-link", () => ({ isMobileBrowser: vi.fn(() => false) }));
vi.mock("@/lib/wallet-mobile", () => ({
  ensureMobileWallet: vi.fn(async () => "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI"),
  signMobileTransaction: vi.fn(async () => "MOBILE_SIGNED"),
}));

const posthog = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("posthog-js", () => ({ default: posthog }));

vi.mock("@stellar/freighter-api", () => ({
  default: {
    isConnected: vi.fn(async () => ({ isConnected: true })),
    requestAccess: vi.fn(async () => ({
      address: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    })),
    getAddress: vi.fn(async () => ({
      address: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    })),
    getNetwork: vi.fn(async () => ({ networkPassphrase: "Test SDF Network ; September 2015" })),
    signTransaction: vi.fn(async () => ({
      signedTxXdr: "SIGNED",
      signerAddress: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    })),
  },
}));

import freighterApi from "@stellar/freighter-api";
import { isMobileBrowser } from "./freighter-link";
import { ensureMobileWallet, signMobileTransaction } from "./wallet-mobile";
import { ANALYTICS_CONSENT_KEY } from "./analytics";
import { ensureWallet, signAndSubmit } from "./wallet";

const PASS = "Test SDF Network ; September 2015";
const participant = {
  walletAddress: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
  email: "player@example.com",
  username: "TestPlayer",
  contactNumber: "+1 555-0199",
};

// Cast to mocked versions for .mockResolvedValueOnce usage
const mocked = freighterApi as unknown as {
  isConnected: ReturnType<typeof vi.fn>;
  requestAccess: ReturnType<typeof vi.fn>;
  getAddress: ReturnType<typeof vi.fn>;
  getNetwork: ReturnType<typeof vi.fn>;
  signTransaction: ReturnType<typeof vi.fn>;
};

afterEach(() => vi.mocked(isMobileBrowser).mockReturnValue(false));

describe("mobile wallet routing", () => {
  beforeEach(() => vi.clearAllMocks());

  it("connects to a phone from desktop even when a browser extension is available", async () => {
    expect(await ensureWallet(PASS, "mobile")).toBe(participant.walletAddress);
    expect(ensureMobileWallet).toHaveBeenCalledExactlyOnceWith(PASS);
    expect(mocked.isConnected).not.toHaveBeenCalled();
    expect(mocked.requestAccess).not.toHaveBeenCalled();
  });

  it("signs with the selected phone instead of switching to the desktop extension", async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      Response.json({ ok: true, data: { txHash: "PHONE_TX" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      signAndSubmit("U", "join", "/submit", PASS, participant, "mobile"),
    ).resolves.toEqual({
      txHash: "PHONE_TX",
    });
    expect(signMobileTransaction).toHaveBeenCalledWith("U", PASS, participant.walletAddress);
    expect(mocked.isConnected).not.toHaveBeenCalled();
    expect(mocked.signTransaction).not.toHaveBeenCalled();
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      signedXdr: "MOBILE_SIGNED",
      intent: "join",
    });
  });

  it("connects mobile browsers without an injected API through WalletConnect", async () => {
    vi.mocked(isMobileBrowser).mockReturnValue(true);
    mocked.isConnected.mockResolvedValueOnce({ isConnected: false });
    expect(await ensureWallet(PASS)).toBe(
      "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    );
    expect(ensureMobileWallet).toHaveBeenCalledWith(PASS);
    expect(mocked.requestAccess).not.toHaveBeenCalled();
  });

  it("keeps Freighter's in-app browser on the injected API", async () => {
    vi.mocked(isMobileBrowser).mockReturnValue(true);
    await ensureWallet(PASS);
    expect(mocked.requestAccess).toHaveBeenCalled();
    expect(ensureMobileWallet).not.toHaveBeenCalled();
  });

  it("submits mobile signed XDR through the existing endpoint", async () => {
    vi.mocked(isMobileBrowser).mockReturnValue(true);
    mocked.isConnected.mockResolvedValueOnce({ isConnected: false });
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      Response.json({ ok: true, data: { txHash: "MOBILE_TX" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(signAndSubmit("UNSIGNED", "join", "/submit", PASS)).resolves.toEqual({
      txHash: "MOBILE_TX",
    });
    expect(signMobileTransaction).toHaveBeenCalledWith(
      "UNSIGNED",
      PASS,
      "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    );
    expect(mocked.signTransaction).not.toHaveBeenCalled();
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      signedXdr: "MOBILE_SIGNED",
      intent: "join",
    });
  });

  it("never submits a rejected or cancelled mobile signature", async () => {
    vi.mocked(isMobileBrowser).mockReturnValue(true);
    mocked.isConnected.mockResolvedValueOnce({ isConnected: false });
    vi.mocked(signMobileTransaction).mockRejectedValueOnce(
      new Error("Signing cancelled. Nothing was submitted."),
    );
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(signAndSubmit("U", "join", "/submit", PASS)).rejects.toThrow(
      /Nothing was submitted/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ensureWallet", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns address when network matches", async () => {
    expect(await ensureWallet(PASS)).toBe(
      "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    );
  });

  it("throws on wrong network passphrase", async () => {
    mocked.getNetwork.mockResolvedValueOnce({
      networkPassphrase: "Public Global Stellar Network ; September 2015",
    });
    await expect(ensureWallet(PASS)).rejects.toMatchObject({
      name: "SubmissionError",
      message: "Wrong network. Switch Freighter to Stellar Testnet, then try again.",
      details: { code: "NETWORK_MISMATCH", retryable: false },
    });
  });

  it("throws when Freighter is not installed (isConnected returns false)", async () => {
    mocked.isConnected.mockResolvedValueOnce({ isConnected: false });
    await expect(ensureWallet(PASS)).rejects.toThrow(/Freighter/);
  });

  it("throws when isConnected returns an error field", async () => {
    mocked.isConnected.mockResolvedValueOnce({
      isConnected: false,
      error: { code: 1, message: "Extension unavailable" },
    });
    await expect(ensureWallet(PASS)).rejects.toThrow(/Extension unavailable/);
  });

  it("throws when requestAccess is denied (error field)", async () => {
    mocked.requestAccess.mockResolvedValueOnce({
      address: "",
      error: { code: 3, message: "User rejected" },
    });
    await expect(ensureWallet(PASS)).rejects.toThrow(
      "Wallet connection was not approved. Approve the Freighter request, then try again.",
    );
  });

  it("throws when getAddress returns an error field", async () => {
    mocked.getAddress.mockResolvedValueOnce({
      address: "",
      error: { code: 2, message: "Could not get address" },
    });
    await expect(ensureWallet(PASS)).rejects.toThrow(
      "Freighter could not read the active account. Unlock Freighter, then try again.",
    );
  });

  it("rejects an invalid address returned by Freighter", async () => {
    mocked.getAddress.mockResolvedValueOnce({ address: "G_INVALID" });

    await expect(ensureWallet(PASS)).rejects.toThrow(/invalid Stellar address/);
  });
});

describe("signAndSubmit", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("does not sign if the account changes between wallet connection and entry approval", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      signAndSubmit("UNSIGNED", "join", "/submit", PASS, {
        ...participant,
        walletAddress: "previously-connected-wallet",
      }),
    ).rejects.toThrow(/wallet account changed/i);
    expect(mocked.signTransaction).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signs then POSTs signed XDR with an Idempotency-Key header and correct body", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, data: { txHash: "TX" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const progress = vi.fn();
    const r = await signAndSubmit(
      "UNSIGNED",
      "deploy",
      "/api/tournaments/t_1/submit",
      PASS,
      undefined,
      "auto",
      progress,
    );
    expect(progress.mock.calls).toEqual([["signing"], ["submitting"]]);

    expect(r.txHash).toBe("TX");
    const [callUrl, callInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(callUrl).toBe("/api/tournaments/t_1/submit");
    expect((callInit.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    expect((callInit.headers as Record<string, string>)["content-type"]).toBe("application/json");
    expect(JSON.parse(callInit.body as string)).toMatchObject({
      signedXdr: "SIGNED",
      intent: "deploy",
    });
    expect(posthog.capture).toHaveBeenCalledOnce();
    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
      tx_hash: "TX",
      transaction_type: "deploy",
      role: "ORGANIZER",
      tournament_id: "t_1",
      network: "Stellar Testnet",
    });
  });

  it("returns the successful result when analytics capture fails", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    posthog.capture.mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: true, data: { txHash: "TX" } }), { status: 200 }),
      ),
    );

    await expect(signAndSubmit("UNSIGNED", "join", "/x", PASS)).resolves.toEqual({ txHash: "TX" });
    expect(posthog.capture).toHaveBeenCalledOnce();
  });

  it("sends participant details to analytics only after a successful join response", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    const fetchMock = vi.fn(async () => {
      expect(posthog.capture).not.toHaveBeenCalled();
      return Response.json({ ok: true, data: { txHash: "JOIN_TX" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(signAndSubmit("U", "join", "/x", PASS, participant)).resolves.toEqual({
      txHash: "JOIN_TX",
    });

    expect(posthog.capture).toHaveBeenCalledOnce();
    expect(posthog.capture).toHaveBeenCalledWith("wallet_transaction_succeeded", {
      wallet_address: participant.walletAddress,
      tx_hash: "JOIN_TX",
      transaction_type: "join",
      role: "PLAYER",
      network: "Stellar Testnet",
      email: "player@example.com",
      username: "TestPlayer",
      contact_number: "+1 555-0199",
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ signedXdr: "SIGNED", intent: "join" });
  });

  it("does not send participant details while a submitted join is pending", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            ok: false,
            error: { code: "TX_PENDING", message: "Pending", txHash: "TX", retryable: true },
          },
          { status: 503 },
        ),
      ),
    );

    await expect(signAndSubmit("U", "join", "/x", PASS, participant)).rejects.toMatchObject({
      details: { txHash: "TX", retryable: true },
    });
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("preserves structured submission failure details", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          // HTTP 200 with an application-level ok:false envelope (the API's own error format)
          new Response(
            JSON.stringify({
              ok: false,
              error: {
                code: "TX_FAILED",
                message: "Transaction failed on-chain",
                txHash: "TX_FAIL",
                retryable: false,
              },
            }),
            {
              status: 422,
              headers: { "content-type": "application/json" },
            },
          ),
      ),
    );
    await expect(signAndSubmit("U", "join", "/x", PASS, participant)).rejects.toMatchObject({
      name: "SubmissionError",
      message: "Transaction failed on-chain",
      details: { code: "TX_FAILED", txHash: "TX_FAIL", retryable: false },
    });
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it.each(["TX_BAD_AUTH", "TX_MALFORMED"])(
    "gives a safe fresh-signature recovery for %s",
    async (code) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                ok: false,
                error: { code, message: "Low-level envelope failure", retryable: false },
              }),
              { status: 400, headers: { "content-type": "application/json" } },
            ),
        ),
      );

      await expect(signAndSubmit("U", "join", "/x", PASS)).rejects.toThrow(
        "The signed transaction is no longer valid. Re-check your wallet, then build and sign a fresh transaction.",
      );
    },
  );

  it("throws a generic message when envelope ok:false has no error field", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          // HTTP 200 with an application-level ok:false envelope (no error message)
          new Response(JSON.stringify({ ok: false }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    await expect(signAndSubmit("U", "join", "/x", PASS)).rejects.toThrow("Submission failed");
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it.each([{}, { txHash: "" }])(
    "does not capture a malformed success response: %j",
    async (data) => {
      localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(JSON.stringify({ ok: true, data }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
        ),
      );

      await expect(signAndSubmit("U", "join", "/x", PASS)).rejects.toThrow("Submission failed");
      expect(posthog.capture).not.toHaveBeenCalled();
    },
  );

  it("throws a clean Error (not SyntaxError) when server returns non-JSON 5xx", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 502,
        text: async () => "<html>bad gateway</html>",
      })),
    );
    await expect(signAndSubmit("U", "deploy", "/x", PASS)).rejects.toThrow(
      "Transaction submission failed. Please try again.",
    );
    await expect(signAndSubmit("U", "deploy", "/x", PASS)).rejects.not.toThrow(
      expect.any(SyntaxError),
    );
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it.each([401, 403, 405])("handles a non-JSON %i submit response safely", async (status) => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("METHOD NOT ALLOWED", { status })),
    );
    await expect(signAndSubmit("U", "deploy", "/x", PASS)).rejects.toThrow(
      status === 401 || status === 403
        ? "Your session has ended. Please log in again."
        : "Transaction submission failed. Please try again.",
    );
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("throws when signTransaction returns an error field", async () => {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "accepted");
    mocked.signTransaction.mockResolvedValueOnce({
      signedTxXdr: "",
      signerAddress: "",
      error: { code: 4, message: "Signing rejected" },
    });
    vi.stubGlobal("fetch", vi.fn());
    await expect(signAndSubmit("U", "join", "/x", PASS, participant)).rejects.toThrow(
      "Transaction signature was not approved. Review the request in Freighter, then try again. Nothing was submitted.",
    );
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it("generates a unique Idempotency-Key for each call", async () => {
    const keys: string[] = [];
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, data: { txHash: "TX" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await signAndSubmit("UNSIGNED", "deploy", "/url", PASS);
    await signAndSubmit("UNSIGNED", "cancel", "/url", PASS);

    for (const [, callInit] of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      keys.push((callInit.headers as Record<string, string>)["Idempotency-Key"] ?? "");
    }
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[0]).not.toBe(keys[1]);
  });
});
