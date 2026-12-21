import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("@/server/services/notice-review", () => ({ listNotices: vi.fn() }));
import { requireUser } from "@/lib/auth-guards";
import { listNotices } from "@/server/services/notice-review";
import AdminNoticesPage from "./page";

const row = {
  id: "n1",
  createdAt: new Date("2026-12-21T01:00:00Z"),
  eventType: "REGISTERED" as const,
  recipient: "player@gmail.com",
  recipientRole: "PLAYER" as const,
  status: "FAILED" as const,
  attempts: 5,
  lastErrorCode: "CONNECTION_FAILED",
  reviewedAt: null,
  reviewedBy: null,
  tournamentId: "t1",
  tournamentName: "Cup",
  acceptedAt: null,
  receivedAt: null,
};
const show = async (params: Record<string, string> = {}) =>
  render(await AdminNoticesPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listNotices).mockResolvedValue({ items: [row], total: 1 });
});
afterEach(() => vi.unstubAllGlobals());

describe("admin email notices page (#445)", () => {
  it("requires an admin and opens on the failures that need review", async () => {
    await show();
    expect(requireUser).toHaveBeenCalledWith("ADMIN");
    expect(listNotices).toHaveBeenCalledWith({ view: "failed", page: 1, take: 25 });
    expect(screen.getByRole("link", { name: "Needs review" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByText("CONNECTION_FAILED")).toBeInTheDocument();
    expect(screen.getByText("player@gmail.com")).toBeInTheDocument();
  });

  it("marks a failure reviewed and refreshes the list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/notices/n1",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ action: "review" }) }),
    );
  });

  it("warns before resending when the first send may have gone out", async () => {
    vi.mocked(listNotices).mockResolvedValue({
      items: [{ ...row, lastErrorCode: "OUTCOME_UNKNOWN" }],
      total: 1,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Send again" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/may already have received/));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers receipt recording only for accepted emails not yet seen in the inbox", async () => {
    const sent = { ...row, status: "SENT" as const, lastErrorCode: null };
    vi.mocked(listNotices).mockResolvedValue({
      items: [
        { ...sent, acceptedAt: new Date() },
        { ...sent, id: "n2", acceptedAt: new Date(), receivedAt: new Date() },
      ],
      total: 2,
    });
    await show({ view: "sent" });
    expect(screen.getAllByRole("button", { name: "Mark received" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Send again" })).toBeNull();
  });

  it("shows an empty state, and falls back to failures for an unknown view", async () => {
    vi.mocked(listNotices).mockResolvedValue({ items: [], total: 0 });
    await show({ view: "nonsense" });
    expect(listNotices).toHaveBeenCalledWith(expect.objectContaining({ view: "failed" }));
    expect(screen.getByText("No notices in this list.")).toBeInTheDocument();
  });
});
