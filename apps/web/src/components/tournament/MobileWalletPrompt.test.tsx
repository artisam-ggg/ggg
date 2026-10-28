import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { snapshot, cancel } = vi.hoisted(() => ({
  snapshot: {
    current: null as null | {
      kind: "connect" | "sign";
      href: string | null;
      cancel: () => void;
      pairingUri?: string;
      networkLabel?: string;
    },
  },
  cancel: vi.fn(),
}));
vi.mock("@/lib/wallet-mobile", () => ({
  getMobileWalletPrompt: () => snapshot.current,
  getServerMobileWalletPrompt: () => null,
  subscribeMobileWalletPrompt: () => () => {},
}));
import { MobileWalletPrompt } from "./MobileWalletPrompt";

describe("MobileWalletPrompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    snapshot.current = null;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone Safari");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows a pairing QR code on desktop without a native app link", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Desktop Chrome");
    snapshot.current = {
      kind: "connect",
      href: "freighterwallet://wc-redirect/wc?uri=encoded",
      pairingUri: "wc:pairing@2?symKey=test",
      cancel,
    };
    render(<MobileWalletPrompt />);
    expect(screen.getByRole("img", { name: /wallet connection qr code/i })).toBeInTheDocument();
    expect(screen.getByText(/scan this QR code with its QR scanner/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Connect in Freighter" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Waiting for your phone/);
  });

  it("keeps desktop transaction approval on the phone", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Desktop Chrome");
    snapshot.current = {
      kind: "sign",
      href: "freighterwallet://wc-redirect/wc?requestId=1",
      cancel,
    };
    render(<MobileWalletPrompt />);
    expect(
      screen.getByText(/approve the transaction. Keep this browser tab open/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Review transaction/ })).not.toBeInTheDocument();
  });

  it("is hidden outside a wallet request", () => {
    render(<MobileWalletPrompt />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows connection progress after opening Freighter and returning before approval", () => {
    snapshot.current = {
      kind: "connect",
      href: "freighterwallet://wc-redirect/wc?uri=encoded",
      cancel,
    };
    render(<MobileWalletPrompt />);
    const link = screen.getByRole("link", { name: "Connect in Freighter" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(screen.getByRole("status")).toHaveTextContent(/connecting your wallet/i);

    const visibility = vi.spyOn(document, "visibilityState", "get");
    visibility.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    visibility.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));

    expect(
      screen.getByRole("dialog", { name: "Processing wallet connection" }),
    ).toBeInTheDocument();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/processing your wallet connection.*waiting for freighter/i);
    expect(status.querySelector("svg")).toHaveClass("animate-spin", "motion-reduce:animate-none");
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each(["focus", "pageshow"])("resumes signing progress on browser %s", (event) => {
    snapshot.current = {
      kind: "sign",
      href: "freighterwallet://wc-redirect/wc?requestId=1",
      cancel,
    };
    render(<MobileWalletPrompt />);
    fireEvent(window, new Event("blur"));
    fireEvent(window, new Event(event));
    expect(screen.getByRole("dialog", { name: "Processing wallet approval" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/processing your wallet approval/i);
    expect(
      screen.getByRole("link", { name: "Review transaction in Freighter" }),
    ).toBeInTheDocument();
  });

  it("clears progress after completion and does not carry it into the next request", () => {
    snapshot.current = { kind: "connect", href: "freighterwallet://connect", cancel };
    const view = render(<MobileWalletPrompt />);
    fireEvent(window, new Event("blur"));
    fireEvent(window, new Event("focus"));
    expect(screen.getByRole("status")).toHaveTextContent(/processing your wallet connection/i);

    snapshot.current = null;
    view.rerender(<MobileWalletPrompt />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent(window, new Event("blur"));
    fireEvent(window, new Event("focus"));
    snapshot.current = { kind: "connect", href: "freighterwallet://new", cancel: vi.fn() };
    view.rerender(<MobileWalletPrompt />);
    expect(screen.getByRole("dialog", { name: "Connect Freighter" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Tap Connect in Freighter/);
  });

  it("provides a focusable app link, installation help, and cancellation", () => {
    snapshot.current = {
      kind: "connect",
      href: "freighterwallet://wc-redirect/wc?uri=encoded",
      cancel,
    };
    render(<MobileWalletPrompt />);
    expect(screen.getByRole("dialog", { name: "Connect Freighter" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect in Freighter" })).toHaveAttribute(
      "href",
      snapshot.current.href,
    );
    expect(screen.getByRole("link", { name: "Install Freighter" })).toHaveAttribute(
      "href",
      "https://freighter.app/",
    );
    expect(screen.getByRole("status")).toHaveTextContent(/Tap Connect in Freighter/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("describes signing approval and supports Escape to cancel", () => {
    snapshot.current = {
      kind: "sign",
      href: "freighterwallet://wc-redirect/wc?requestId=1&sessionTopic=session",
      cancel,
      networkLabel: "Testnet",
    };
    render(<MobileWalletPrompt />);
    const dialog = screen.getByRole("dialog", { name: "Approve transaction in Freighter" });
    expect(screen.getByText(/return to this browser to continue/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review transaction in Freighter" })).toHaveAttribute(
      "href",
      snapshot.current.href,
    );
    expect(screen.getByText("Network: Testnet")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(cancel).toHaveBeenCalledOnce();
  });
  it("does not expose an app link while the transaction request is still being prepared", () => {
    snapshot.current = { kind: "sign", href: null, cancel };
    render(<MobileWalletPrompt />);
    expect(screen.getByRole("button", { name: /preparing transaction/i })).toBeDisabled();
    expect(
      screen.queryByRole("link", { name: "Review transaction in Freighter" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Connect in Freighter" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Keep this browser open/);
  });
  it("provides a copy-and-paste fallback for a connection that only launches the app", async () => {
    const writeText = vi.fn(async () => {});
    const originalNavigator = navigator;
    vi.stubGlobal(
      "navigator",
      new Proxy(originalNavigator, {
        get: (target, key) =>
          key === "clipboard" ? { writeText } : Reflect.get(target, key, target),
      }),
    );
    snapshot.current = {
      kind: "connect",
      href: "freighterwallet://wc-redirect/wc?uri=encoded",
      pairingUri: "wc:pairing@2?symKey=test",
      cancel,
    };
    render(<MobileWalletPrompt />);
    fireEvent.click(screen.getByRole("button", { name: "Copy connection link" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Connection link copied" })).toBeInTheDocument(),
    );
    expect(writeText).toHaveBeenCalledExactlyOnceWith(snapshot.current.pairingUri);
    expect(screen.getByText(/QR scanner/)).toBeInTheDocument();
  });
});
