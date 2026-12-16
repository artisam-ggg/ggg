import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  return {
    listeners,
    open: vi.fn(),
    refresh: vi.fn(),
    client: {
      on: vi.fn((name: string, listener: (event: unknown) => void) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name)!.add(listener);
      }),
      off: vi.fn((name: string, listener: (event: unknown) => void) => {
        listeners.get(name)?.delete(listener);
      }),
      connect: vi.fn(),
      request: vi.fn(),
      disconnect: vi.fn(async () => {}),
      session: { get: vi.fn() },
      core: { pairing: { disconnect: vi.fn(async () => {}) } },
    },
  };
});
vi.mock("@walletconnect/sign-client", () => ({ default: { init: async () => mocks.client } }));
vi.mock("@stellar/varial-sdk", () => ({
  default: { isConnected: async () => ({ isConnected: false }) },
}));
vi.mock("@/lib/freighter-link", async (original) => ({
  ...(await original<typeof import("@/lib/freighter-link")>()),
  openFreighter: mocks.open,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/analytics", () => ({
  captureWalletConnected: vi.fn(),
  captureWalletTransactionSucceeded: vi.fn(),
}));
vi.mock("@/lib/wallet-signup", () => ({ trackWalletSignup: vi.fn() }));
// Readiness has its own tests; keep this flow test's strict fetch mock focused on joining.
vi.mock("./TestnetReadinessPanel", () => ({ TestnetReadinessPanel: () => null }));
vi.mock("qrcode.react", () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qr" data-value={value} />,
}));
vi.mock("@/components/auth/EmailVerificationControls", () => ({
  EmailVerificationControls: ({
    email,
    onVerified,
  }: {
    email: string;
    onVerified: (proof: { email: string; token: string; expiresAt: string }) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onVerified({ email, token: "a".repeat(64), expiresAt: "2099-01-01T00:00:00.000Z" })
      }
    >
      Verify test Gmail
    </button>
  ),
}));

import { JoinCard } from "./JoinCard";
import { MobileWalletPrompt } from "./MobileWalletPrompt";
import { disconnectMobileWallet, getMobileWalletPrompt } from "@/lib/wallet-mobile";

const ADDRESS = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const PASS = "Test SDF Network ; September 2015";
const URI = "wc:pairing@2?relay-protocol=irn&symKey=test-key";
const session = () => ({
  topic: "session-topic",
  expiry: Date.now() / 1000 + 3600,
  namespaces: {
    stellar: { accounts: [`stellar:testnet:${ADDRESS}`], methods: ["stellar_signXDR"] },
  },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("mobile player wallet handoff", () => {
  let visibility: DocumentVisibilityState;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID", "a".repeat(32));
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    mocks.client.session.get.mockImplementation(session);
  });
  afterEach(async () => {
    cleanup();
    await disconnectMobileWallet();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("recovers from a cancelled transaction without losing the participant details or locking joining", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Safari");
    mocks.client.connect.mockResolvedValue({ uri: URI, approval: async () => session() });
    mocks.client.request.mockReturnValue(new Promise(() => {}));
    const submitted = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/participations?"))
          return Response.json({ ok: true, data: { pendingJoinSubmissions: [] } });
        if (url.endsWith("/join/eligibility"))
          return Response.json({ ok: true, data: { eligible: true } });
        if (url.endsWith("/join"))
          return Response.json({ ok: true, data: { unsignedXdr: "UNSIGNED", network: "testnet" } });
        submitted();
        throw new Error("Unexpected submission");
      }),
    );
    render(
      <>
        <JoinCard
          tournamentId="test-tournament"
          contractId="C_TEST"
          entryFee="0"
          asset="XLM"
          joinUrl="https://ggg.quest/tournaments/test-tournament"
          passphrase={PASS}
          network="testnet"
          confirmedParticipants={[]}
          settlementDeadline={4_000_000_000}
        />
        <MobileWalletPrompt />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Join Tournament" }));
    fireEvent.change(screen.getByLabelText(/participant name/i), {
      target: { value: "MobilePlayer" },
    });
    fireEvent.change(screen.getByLabelText(/contact number/i), {
      target: { value: "+1 555-0199" },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "player@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    fireEvent.click(await screen.findByRole("button", { name: "Verify test Gmail" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue to tournament entry" }));
    await screen.findByRole("dialog", { name: "Approve transaction in Varial" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Signing cancelled/);
    expect(submitted).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Review details and retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to details" }));
    expect(screen.getByLabelText(/participant name/i)).toHaveValue("MobilePlayer");
    expect(screen.getByLabelText(/email address/i)).toHaveValue("player@gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial" }));
    // The first proof was consumed by the prepare attempt: verify again.
    fireEvent.click(await screen.findByRole("button", { name: "Verify test Gmail" }));
    expect(
      await screen.findByRole("button", { name: "Continue to tournament entry" }),
    ).toBeEnabled();
  });

  it.each([
    ["Android Chrome", "0", "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile"],
    ["Android Chrome", "10000000", "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile"],
    ["Desktop Chrome", "0", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140"],
    ["Desktop Chrome", "10000000", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140"],
    [
      "iPhone Safari",
      "0",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18 Mobile Safari",
    ],
    [
      "iPhone Safari",
      "10000000",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18 Mobile Safari",
    ],
  ])(
    "%s with entry fee %s connects and signs with Varial on the phone",
    async (_browser, entryFee, userAgent) => {
      const onPhone = /Android|iPhone/.test(userAgent);
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
      const approval = deferred<ReturnType<typeof session>>();
      const signed = deferred<{ signedXDR: string }>();
      const submitResponse = deferred<Response>();
      mocks.client.connect.mockResolvedValue({ uri: URI, approval: () => approval.promise });
      mocks.client.request.mockReturnValue(signed.promise);
      const unsignedXdr = entryFee === "0" ? "UNSIGNED_FREE" : "UNSIGNED_PAID";
      const signedXdr = entryFee === "0" ? "SIGNED_FREE" : "SIGNED_PAID";
      const submitted = vi.fn();
      const built = vi.fn();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url.startsWith("/api/participations?"))
            return Response.json({ ok: true, data: { items: [], pendingJoinSubmissions: [] } });
          if (url.endsWith("/join/eligibility"))
            return Response.json({ ok: true, data: { eligible: true } });
          if (url.endsWith("/join")) {
            built(JSON.parse(init!.body as string));
            return Response.json({ ok: true, data: { unsignedXdr, network: "testnet" } });
          }
          if (url.endsWith("/submit")) {
            submitted(JSON.parse(init!.body as string));
            return submitResponse.promise;
          }
          throw new Error("Unexpected request");
        }),
      );
      render(
        <>
          <JoinCard
            tournamentId="test-tournament"
            contractId="C_TEST"
            entryFee={entryFee}
            asset="XLM"
            joinUrl="https://beta.app.ggg.quest/tournaments/test-tournament"
            passphrase={PASS}
            network="testnet"
            confirmedParticipants={[]}
            settlementDeadline={4_000_000_000}
          />
          <MobileWalletPrompt />
        </>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Join Tournament" }));
      fireEvent.change(screen.getByLabelText(/participant name/i), {
        target: { value: "MobilePlayer" },
      });
      fireEvent.change(screen.getByLabelText(/contact number/i), {
        target: { value: "+1 555-0199" },
      });
      fireEvent.change(screen.getByLabelText(/email address/i), {
        target: { value: "player@gmail.com" },
      });
      expect(mocks.open).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Continue to Wallet" }));
      expect(screen.getByRole("dialog", { name: "Connect Wallet" })).toBeInTheDocument();
      expect(mocks.client.connect).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole("button", {
          name: onPhone ? "Connect Varial" : "Connect wallet on phone",
        }),
      );
      await screen.findByRole("dialog", { name: "Connect Varial" });
      const qr = screen.getByRole("img", { name: /wallet connection qr code/i });
      expect(qr.querySelector("[data-value]")).toHaveAttribute("data-value", URI);
      const scheme = userAgent.includes("Android") ? "intent" : "freighterwallet";
      const suffix =
        scheme === "intent"
          ? "#Intent;scheme=freighterwallet;package=org.stellar.freighterwallet;end"
          : "";
      expect(mocks.open).not.toHaveBeenCalled();
      expect(mocks.client.request).not.toHaveBeenCalled();
      if (onPhone) {
        const connect = screen.getByRole("link", { name: "Connect in Varial" });
        expect(connect).toHaveAttribute(
          "href",
          `${scheme}://wc-redirect/wc?uri=${encodeURIComponent(URI)}${suffix}`,
        );
        connect.addEventListener("click", (event) => {
          event.preventDefault();
          visibility = "hidden";
        });
        fireEvent.click(connect);
        fireEvent(document, new Event("visibilitychange"));
        visibility = "visible";
        fireEvent(document, new Event("visibilitychange"));
        expect(
          screen.getByRole("dialog", { name: "Processing wallet connection" }),
        ).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent(/processing your wallet connection/i);
        expect(built).not.toHaveBeenCalled();
      } else {
        expect(screen.queryByRole("link", { name: "Connect in Varial" })).not.toBeInTheDocument();
      }
      await act(async () => {
        approval.resolve(session());
      });
      // Connected (address only): verify Gmail for this wallet before any entry is prepared.
      expect(await screen.findByRole("dialog", { name: "Verify Email" })).toBeInTheDocument();
      expect(mocks.client.request).not.toHaveBeenCalled();
      expect(built).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
      const connectedStep = await screen.findByRole("dialog", {
        name: "Email verified for this wallet",
      });
      expect(mocks.client.request).not.toHaveBeenCalled();
      expect(built).not.toHaveBeenCalled();
      const card = screen.getByTestId("join-actions").closest(".kinetic-glass");
      expect(card).not.toContainElement(connectedStep);
      visibility = "visible";
      fireEvent(document, new Event("visibilitychange"));
      fireEvent.click(screen.getByRole("button", { name: "Hide progress" }));
      expect(screen.getByRole("button", { name: "Continue joining" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Continue joining" }));
      expect(
        screen.getByRole("dialog", { name: "Email verified for this wallet" }),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Continue to tournament entry" }));
      await waitFor(() => expect(mocks.client.request).toHaveBeenCalledOnce());
      expect(built).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          playerAddress: ADDRESS,
          email: "player@gmail.com",
          emailVerificationToken: "a".repeat(64),
        }),
      );
      expect(mocks.client.request).toHaveBeenCalledWith({
        topic: "session-topic",
        chainId: "stellar:testnet",
        request: { method: "stellar_signXDR", params: { xdr: unsignedXdr } },
      });
      expect(getMobileWalletPrompt()?.href).toBeNull();
      expect(screen.getByRole("button", { name: /preparing transaction/i })).toBeDisabled();
      expect(submitted).not.toHaveBeenCalled();
      if (onPhone)
        mocks.open.mockImplementation(() => {
          visibility = "hidden";
        });
      act(() => {
        mocks.listeners
          .get("session_request_sent")
          ?.forEach((listener) =>
            listener({ ...mocks.client.request.mock.calls[0]![0], id: 12345 }),
          );
      });
      if (onPhone) {
        const review = screen.getByRole("link", { name: "Review transaction in Varial" });
        expect(review).toHaveAttribute(
          "href",
          `${scheme}://wc-redirect/wc?requestId=12345&sessionTopic=session-topic${suffix}`,
        );
      } else {
        expect(
          screen.queryByRole("link", { name: "Review transaction in Varial" }),
        ).not.toBeInTheDocument();
      }
      if (onPhone) expect(mocks.open).toHaveBeenCalledOnce();
      else expect(mocks.open).not.toHaveBeenCalled();
      await act(async () => {
        signed.resolve({ signedXDR: signedXdr });
      });
      if (onPhone) {
        expect(submitted).not.toHaveBeenCalled();
        visibility = "visible";
        fireEvent(document, new Event("visibilitychange"));
      }
      await waitFor(() =>
        expect(submitted).toHaveBeenCalledExactlyOnceWith({ signedXdr, intent: "join" }),
      );
      const confirming = screen.getByRole("dialog", { name: "Confirming your entry" });
      expect(card).not.toContainElement(confirming);
      expect(confirming.querySelector('[aria-current="step"]')).toHaveTextContent("Confirmation");
      await act(async () => {
        submitResponse.resolve(Response.json({ ok: true, data: { txHash: "CONFIRMED_TX" } }));
      });
      expect(
        await screen.findByRole("heading", { name: "Registration confirmed" }),
      ).toBeInTheDocument();
      if (entryFee === "0")
        expect(
          screen.getByText("Free entry confirmed. No entry fee was transferred."),
        ).toBeInTheDocument();
    },
  );
});
