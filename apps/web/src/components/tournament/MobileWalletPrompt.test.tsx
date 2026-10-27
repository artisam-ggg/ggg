import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { snapshot, cancel } = vi.hoisted(() => ({
  snapshot: {
    current: null as null | { kind: "connect" | "sign"; href: string; cancel: () => void },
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
  });

  it("is hidden outside a wallet request", () => {
    render(<MobileWalletPrompt />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("provides a focusable app link, installation help, and cancellation", () => {
    snapshot.current = { kind: "connect", href: "freighterwallet://wc?uri=encoded", cancel };
    render(<MobileWalletPrompt />);
    expect(screen.getByRole("dialog", { name: "Connect Freighter" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Freighter" })).toHaveAttribute(
      "href",
      snapshot.current.href,
    );
    expect(screen.getByRole("link", { name: "Install Freighter" })).toHaveAttribute(
      "href",
      "https://freighter.app/",
    );
    expect(screen.getByRole("status")).toHaveTextContent(/tap Open Freighter/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("describes signing approval and supports Escape to cancel", () => {
    snapshot.current = { kind: "sign", href: "freighterwallet://", cancel };
    render(<MobileWalletPrompt />);
    const dialog = screen.getByRole("dialog", { name: "Approve in Freighter" });
    expect(screen.getByText(/return to this browser to continue/)).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(cancel).toHaveBeenCalledOnce();
  });
});
