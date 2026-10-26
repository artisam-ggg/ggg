import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("@/server/services/admin", () => ({
  getUserAdminDetail: vi.fn(),
  getTournamentAdminDetail: vi.fn(),
}));
vi.mock("@/components/admin/UserRoleForm", () => ({ UserRoleForm: () => null }));
vi.mock("@/components/admin/ResetPasswordButton", () => ({ ResetPasswordButton: () => null }));
vi.mock("@/components/admin/DeleteUserButton", () => ({ DeleteUserButton: () => null }));
vi.mock("@/components/admin/TournamentEditForm", () => ({ TournamentEditForm: () => null }));
vi.mock("@/components/admin/TournamentCancelButton", () => ({
  TournamentCancelButton: () => null,
}));

import { requireUser } from "@/lib/auth-guards";
import { getUserAdminDetail, getTournamentAdminDetail } from "@/server/services/admin";
import UserDetailPage from "./users/[id]/page";
import TournamentDetailPage from "./tournaments/[id]/page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "Admin", role: "ADMIN" });
});

describe("admin detail pagination", () => {
  it("keeps participant and payout pages independent", async () => {
    vi.mocked(getTournamentAdminDetail).mockResolvedValue({
      id: "t1",
      name: "Cup",
      gameTitle: "Game",
      status: "ACTIVE",
      asset: "XLM",
      entryFee: "100",
      distributionBps: [6000, 3000, 1000],
      contractId: null,
      tokenAddr: "token",
      organizerId: "u1",
      organizerUsername: "Organizer",
      organizerAddr: "GORGANIZER",
      refereeAddr: "GREFEREE",
      coverImageKey: null,
      pool: "8000",
      deployTxHash: null,
      pendingDeployTxHash: null,
      initializeTxHash: null,
      participants: [],
      payouts: [],
      hasMoreParticipants: true,
      totalParticipants: 100,
      totalPayouts: 60,
      hasMorePayouts: false,
      createdAt: new Date(0).toISOString(),
      finalizedAt: null,
      cancelledAt: null,
    });
    render(
      await TournamentDetailPage({
        params: Promise.resolve({ id: "t1" }),
        searchParams: Promise.resolve({ participantsPage: "2", payoutsPage: "3" }),
      }),
    );
    expect(getTournamentAdminDetail).toHaveBeenCalledWith("t1", {
      participantsPage: 2,
      payoutsPage: 3,
    });
    const participants = within(
      screen.getByRole("navigation", { name: "Participants pagination" }),
    );
    expect(participants.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/tournaments/t1?participantsPage=3&payoutsPage=3",
    );
    const payouts = within(screen.getByRole("navigation", { name: "Payouts pagination" }));
    expect(payouts.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/admin/tournaments/t1?participantsPage=2&payoutsPage=2",
    );
    expect(payouts.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getByText("8000 XLM")).toBeInTheDocument();
  });

  it("paginates a user's tournament history", async () => {
    vi.mocked(getUserAdminDetail).mockResolvedValue({
      id: "u1",
      username: "Organizer",
      role: "ORGANIZER",
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
      tournaments: [],
      hasMoreTournaments: false,
      totalTournaments: 15,
    });
    render(
      await UserDetailPage({
        params: Promise.resolve({ id: "u1" }),
        searchParams: Promise.resolve({ page: "2", take: "10" }),
      }),
    );
    expect(getUserAdminDetail).toHaveBeenCalledWith("u1", { page: 2, take: 10 });
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/admin/users/u1?take=10",
    );
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
  });

  it.each(["user", "tournament"])(
    "rejects invalid %s detail pagination before querying",
    async (type) => {
      const props = {
        params: Promise.resolve({ id: "one" }),
        searchParams: Promise.resolve({ page: "-1", participantsPage: "0" }),
      };
      render(await (type === "user" ? UserDetailPage(props) : TournamentDetailPage(props)));
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Reset pagination" })).toBeInTheDocument();
      expect(getUserAdminDetail).not.toHaveBeenCalled();
      expect(getTournamentAdminDetail).not.toHaveBeenCalled();
    },
  );
});
