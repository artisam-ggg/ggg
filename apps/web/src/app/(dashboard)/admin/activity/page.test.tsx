import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("@/server/services/admin-activity", () => ({ getAdminActivity: vi.fn() }));
import { requireUser } from "@/lib/auth-guards";
import { getAdminActivity } from "@/server/services/admin-activity";
import AdminActivityPage from "./page";
import {
  adminActivityQuerySchema,
  readActivitySearchParams,
} from "@/lib/validation/admin-activity";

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
    total: 101,
  });
});

describe("admin activity page", () => {
  it.each(["wallets", "registrations", "submissions", "events", "analytics"])(
    "paginates %s in both directions and resets pages when filters or sources change",
    async (source) => {
      render(
        await AdminActivityPage({
          searchParams: Promise.resolve({
            source,
            page: "3",
            take: "10",
            search: "Player",
            role: ["PLAYER", "REFEREE"],
          }),
        }),
      );
      expect(getAdminActivity).toHaveBeenCalledWith(
        expect.objectContaining({ source, page: 3, take: 10 }),
        { includeTotal: true },
      );
      for (const [name, page] of [
        ["Previous", "2"],
        ["Next", "4"],
      ] as const) {
        const params = new URL(
          screen.getByRole("link", { name }).getAttribute("href")!,
          "http://localhost",
        ).searchParams;
        expect(params.get("page")).toBe(page);
        expect(params.get("take")).toBe("10");
        expect(params.get("search")).toBe("Player");
        expect(params.getAll("role")).toEqual(["PLAYER", "REFEREE"]);
        expect(params.has("cursor")).toBe(false);
      }
      expect(screen.getByText(/Page 3/)).toBeInTheDocument();
      for (const name of [
        "First page",
        "Refresh / newest",
        "Remove Role: Player",
        "PostHog activity",
      ]) {
        const params = new URL(
          screen.getByRole("link", { name }).getAttribute("href")!,
          "http://localhost",
        ).searchParams;
        expect(params.has("page")).toBe(false);
      }
    },
  );

  it("keeps a way back from an empty later page and disables Next", async () => {
    vi.mocked(getAdminActivity).mockResolvedValue({ items: [], nextCursor: null });
    render(await AdminActivityPage({ searchParams: Promise.resolve({ page: "2" }) }));
    expect(screen.getByRole("link", { name: "Previous" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getByText("Next")).toHaveAttribute("aria-disabled", "true");
  });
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
      expect(
        within(screen.getByRole("region", { name: "Activity records" })).getByText(value),
      ).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "PostHog activity" })).toHaveAttribute(
      "href",
      "/admin/activity?source=analytics",
    );
    expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toContain("page=2");
  });
  it("shows selected filters with removable chips and retains them during navigation", async () => {
    render(
      await AdminActivityPage({
        searchParams: Promise.resolve({
          source: "events",
          startDate: "2026-10-01",
          endDate: "2026-10-23",
          role: ["PLAYER", "REFEREE"],
          status: "CONFIRMED",
          activity: ["REGISTERED", "FINALIZED"],
          cursor: "old-page",
        }),
      }),
    );
    expect(screen.getByLabelText("From date (UTC)")).toHaveValue("2026-10-01");
    expect(screen.getByLabelText("Through date (UTC)")).toHaveValue("2026-10-23");
    const remove = screen.getByRole("link", { name: "Remove Role: Player" });
    const params = new URL(remove.getAttribute("href")!, "http://localhost").searchParams;
    expect(params.getAll("role")).toEqual(["REFEREE"]);
    expect(params.getAll("activity")).toEqual(["REGISTERED", "FINALIZED"]);
    expect(params.has("cursor")).toBe(false);
    const next = new URL(
      screen.getByRole("link", { name: "Next" }).getAttribute("href")!,
      "http://localhost",
    ).searchParams;
    expect(next.getAll("role")).toEqual(["PLAYER", "REFEREE"]);
    expect(next.get("startDate")).toBe("2026-10-01");
    expect(screen.getByRole("link", { name: "Clear all filters" })).toHaveAttribute(
      "href",
      "/admin/activity?source=events",
    );
  });
  it("checks the role before reading or rendering private data", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("Forbidden"));
    await expect(AdminActivityPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "Forbidden",
    );
    expect(getAdminActivity).not.toHaveBeenCalled();
  });
  it("submits every checked value and resets the page cursor when applying filters", async () => {
    render(
      await AdminActivityPage({
        searchParams: Promise.resolve({ source: "wallets", cursor: "previous-page" }),
      }),
    );
    for (const label of ["Player", "Referee", "Connected", "On chain activity", "Wallet signup"])
      fireEvent.click(screen.getByLabelText(label));
    fireEvent.change(screen.getByLabelText("From date (UTC)"), { target: { value: "2026-10-01" } });
    const form = screen.getByRole("button", { name: "Apply filters" }).closest("form")!;
    const params = new URLSearchParams(
      Array.from(new FormData(form), ([key, value]) => [key, String(value)]),
    );
    const query = adminActivityQuerySchema.parse(readActivitySearchParams(params));
    expect(query).toMatchObject({
      source: "wallets",
      role: ["PLAYER", "REFEREE"],
      status: ["CONNECTED", "ON_CHAIN_ACTIVITY"],
      activity: ["WALLET_SIGNUP"],
      startDate: "2026-10-01",
    });
    expect(query.cursor).toBeUndefined();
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
