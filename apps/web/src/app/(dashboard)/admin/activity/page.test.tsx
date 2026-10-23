import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("@/server/services/admin-activity", () => ({ getAdminActivity: vi.fn() }));
import { requireUser } from "@/lib/auth-guards";
import { getAdminActivity } from "@/server/services/admin-activity";
import AdminActivityPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
  vi.mocked(getAdminActivity).mockResolvedValue({
    items: [
      {
        id: "p1",
        timestamp: "2026-10-23T00:00:00Z",
        activity: "REGISTERED",
        walletAddress: "GPLAYER",
        role: "PLAYER",
        username: "Player",
        email: "private@example.com",
        contactNumber: "+123456789",
        status: "CONFIRMED",
        tournamentId: "t1",
        tournamentName: "Cup",
        txHash: "hash",
        details: "Tournament: ACTIVE",
      },
    ],
    nextCursor: "p1",
  });
});

describe("admin activity page", () => {
  it("renders private contact and transaction information and source navigation", async () => {
    render(await AdminActivityPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { name: "Activity" })).toBeInTheDocument();
    for (const value of [
      "GPLAYER",
      "PLAYER",
      "Player",
      "private@example.com",
      "+123456789",
      "CONFIRMED",
      "hash",
    ]) {
      expect(screen.getByText(value)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "PostHog activity" })).toHaveAttribute(
      "href",
      "/admin/activity?source=analytics",
    );
    expect(screen.getByRole("link", { name: "Older activity" }).getAttribute("href")).toContain(
      "cursor=p1",
    );
  });
  it("checks the role before reading or rendering private data", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("Forbidden"));
    await expect(AdminActivityPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "Forbidden",
    );
    expect(getAdminActivity).not.toHaveBeenCalled();
  });
  it("shows a recoverable validation error without querying the data source", async () => {
    render(
      await AdminActivityPage({
        searchParams: Promise.resolve({ source: "analytics", cursor: "bad" }),
      }),
    );
    expect(screen.getByRole("link", { name: "Reset filters" })).toBeInTheDocument();
    expect(getAdminActivity).not.toHaveBeenCalled();
  });
});
