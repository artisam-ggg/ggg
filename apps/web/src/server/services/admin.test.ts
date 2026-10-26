import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    tournament: {
      count: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));
vi.mock("@/lib/session-store", () => ({
  revokeAllForUser: vi.fn(),
}));

import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { revokeAllForUser } from "@/lib/session-store";
import {
  getAdminOverview,
  listUsers,
  getUserAdminDetail,
  updateUser,
  deleteUser,
  listAllTournaments,
  getTournamentAdminDetail,
  updateTournament,
} from "./admin";

const userMocks = prisma.user as unknown as {
  count: ReturnType<typeof vi.fn>;
  findMany: ReturnType<typeof vi.fn>;
  findUnique: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
};

const tournamentMocks = prisma.tournament as unknown as {
  count: ReturnType<typeof vi.fn>;
  groupBy: ReturnType<typeof vi.fn>;
  findMany: ReturnType<typeof vi.fn>;
  findUnique: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
};

const revokeAllForUserMock = revokeAllForUser as ReturnType<typeof vi.fn>;

function mockUser(
  overrides: Partial<{
    id: string;
    username: string;
    role: string;
    createdAt: Date;
    updatedAt: Date;
    tournaments: unknown[];
  }> = {},
) {
  return {
    id: "u1",
    username: "admin",
    role: "ADMIN",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    tournaments: [],
    _count: { tournaments: overrides.tournaments?.length ?? 0 },
    ...overrides,
  };
}

function mockTournament(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "t1",
    name: "Tournament",
    gameTitle: "Game",
    status: "ACTIVE",
    asset: "XLM",
    entryFee: BigInt(100),
    distributionBps: [5000, 3000, 2000],
    contractId: "contract-id",
    tokenAddr: "token-addr",
    organizerId: "u2",
    organizer: { id: "u2", username: "organizer" },
    organizerAddr: "organizer-addr",
    refereeAddr: "referee-addr",
    coverImageKey: null,
    participants: [],
    _count: {
      participants: Array.isArray(overrides.participants) ? overrides.participants.length : 0,
      payouts: Array.isArray(overrides.payouts) ? overrides.payouts.length : 0,
    },
    payouts: [],
    createdAt: new Date(0),
    finalizedAt: null,
    cancelledAt: null,
    ...overrides,
  };
}

describe("getAdminOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userMocks.count.mockResolvedValue(4);
    tournamentMocks.count.mockResolvedValue(7);
    tournamentMocks.groupBy.mockResolvedValue([{ status: "ACTIVE", _count: { _all: 2 } }]);
    userMocks.findMany.mockResolvedValue([
      { id: "u1", username: "admin", role: "ADMIN", createdAt: new Date(0) },
    ]);
  });

  it("returns counts and users", async () => {
    const o = await getAdminOverview();
    expect(o.userCount).toBe(4);
    expect(o.tournamentCount).toBe(7);
    expect(o.byStatus.ACTIVE).toBe(2);
    expect(o.users[0]!.username).toBe("admin");
  });

  it("limits recent users to the requested page while preserving overall totals", async () => {
    userMocks.findMany.mockResolvedValue(
      Array.from({ length: 3 }, (_, i) => mockUser({ id: `u${i}` })),
    );
    const o = await getAdminOverview({ page: 2, take: 2 });
    expect(userMocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 2, take: 3 }));
    expect(o.users).toHaveLength(2);
    expect(o.usersNextCursor).toBe("u1");
    expect(o.userCount).toBe(4);
    expect(o.tournamentCount).toBe(7);
  });

  it("initialises zero counts for statuses not returned by groupBy", async () => {
    const o = await getAdminOverview();
    expect(o.byStatus.DRAFT).toBe(0);
    expect(o.byStatus.FINISHED).toBe(0);
    expect(o.byStatus.CANCELLED).toBe(0);
  });

  it("serialises createdAt to ISO string", async () => {
    const o = await getAdminOverview();
    expect(typeof o.users[0]!.createdAt).toBe("string");
    expect(o.users[0]!.createdAt).toBe(new Date(0).toISOString());
  });

  it("does not include passwordHash in returned users", async () => {
    const o = await getAdminOverview();
    for (const u of o.users) {
      expect(u).not.toHaveProperty("passwordHash");
    }
  });
});

describe("listUsers", () => {
  it("counts and pages the same user creation date range with other filters", async () => {
    userMocks.findMany.mockResolvedValue([]);
    userMocks.count.mockResolvedValue(42);
    const result = await listUsers({
      page: 3,
      take: 10,
      search: "Alex",
      role: "ADMIN",
      startDate: "2026-10-01",
      endDate: "2026-10-26",
    });
    const where = {
      username: { contains: "Alex", mode: "insensitive" },
      role: "ADMIN",
      createdAt: { gte: new Date("2026-10-01T00:00:00Z"), lt: new Date("2026-10-27T00:00:00Z") },
    };
    expect(userMocks.count).toHaveBeenCalledWith({ where });
    expect(userMocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 20 }));
    expect(result.total).toBe(42);
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips earlier pages without changing user filters", async () => {
    userMocks.findMany.mockResolvedValue([]);
    await listUsers({ page: 3, take: 10, search: "Alex", role: "ORGANIZER" });
    expect(userMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 20,
        take: 11,
        where: { username: { contains: "Alex", mode: "insensitive" }, role: "ORGANIZER" },
      }),
    );
  });

  it("paginates users and returns a nextCursor", async () => {
    const users = Array.from({ length: 21 }, (_, i) => ({
      id: `u${i}`,
      username: `user${i}`,
      role: "ORGANIZER",
      createdAt: new Date(i * 1000),
    }));
    userMocks.findMany.mockResolvedValue(users);

    const { items, nextCursor } = await listUsers({ take: 20 });
    expect(items).toHaveLength(20);
    expect(nextCursor).toBe("u19");
  });

  it("returns null nextCursor when there are no more pages", async () => {
    userMocks.findMany.mockResolvedValue([
      { id: "u1", username: "user1", role: "ORGANIZER", createdAt: new Date(0) },
    ]);

    const { items, nextCursor } = await listUsers({ take: 20 });
    expect(items).toHaveLength(1);
    expect(nextCursor).toBeNull();
  });

  it("combines case-insensitive username search and role filtering before pagination", async () => {
    userMocks.findMany.mockResolvedValue([]);
    await listUsers({ take: 10, search: "Alex", role: "ORGANIZER", cursor: "u9" });
    expect(userMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { username: { contains: "Alex", mode: "insensitive" }, role: "ORGANIZER" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 11,
        cursor: { id: "u9" },
        skip: 1,
        select: { id: true, username: true, role: true, createdAt: true },
      }),
    );
  });

  it("does not skip the lookahead user on the next page", async () => {
    const users = Array.from({ length: 5 }, (_, i) => mockUser({ id: `u${i}` }));
    userMocks.findMany.mockImplementation(({ cursor, skip = 0, take }) => {
      const start = cursor ? users.findIndex((user) => user.id === cursor.id) + skip : 0;
      return Promise.resolve(users.slice(start, start + take));
    });
    const first = await listUsers({ take: 2, role: "ADMIN" });
    const second = await listUsers({ take: 2, role: "ADMIN", cursor: first.nextCursor! });
    const third = await listUsers({ take: 2, role: "ADMIN", cursor: second.nextCursor! });
    expect([...first.items, ...second.items, ...third.items].map((user) => user.id)).toEqual(
      users.map((user) => user.id),
    );
    expect(third.nextCursor).toBeNull();
  });

  it("leaves the list unrestricted when filters are empty", async () => {
    userMocks.findMany.mockResolvedValue([]);
    await listUsers({ take: 20, search: "" });
    expect(userMocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
  });
});

describe("getUserAdminDetail", () => {
  it("limits the user's tournament history to one page plus lookahead", async () => {
    userMocks.findUnique.mockResolvedValue(
      mockUser({ tournaments: [mockTournament(), mockTournament(), mockTournament()] }),
    );
    const detail = await getUserAdminDetail("u1", { page: 3, take: 2 });
    expect(userMocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          tournaments: expect.objectContaining({ skip: 4, take: 3 }),
        }),
      }),
    );
    expect(detail!.tournaments).toHaveLength(2);
    expect(detail!.hasMoreTournaments).toBe(true);
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns user detail with tournaments and serialised dates", async () => {
    userMocks.findUnique.mockResolvedValue(
      mockUser({
        tournaments: [
          { id: "t1", name: "T1", gameTitle: "G1", status: "ACTIVE", createdAt: new Date(1000) },
        ],
      }),
    );

    const detail = await getUserAdminDetail("u1");
    expect(detail).not.toBeNull();
    expect(detail!.username).toBe("admin");
    expect(detail!.tournaments).toHaveLength(1);
    expect(detail!.tournaments[0]!.createdAt).toBe(new Date(1000).toISOString());
    expect(detail).not.toHaveProperty("passwordHash");
  });

  it("returns null when user is not found", async () => {
    userMocks.findUnique.mockResolvedValue(null);
    expect(await getUserAdminDetail("missing")).toBeNull();
  });
});

describe("updateUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userMocks.update.mockResolvedValue({});
  });

  it("updates the user role and revokes sessions", async () => {
    const result = await updateUser("u2", { role: "ADMIN" }, { id: "u1", role: "ADMIN" });
    expect(userMocks.update).toHaveBeenCalledWith({
      where: { id: "u2" },
      data: { role: "ADMIN" },
    });
    expect(revokeAllForUserMock).toHaveBeenCalledWith("u2");
    expect(result).toEqual({});
  });

  it("blocks self-demote", async () => {
    await expect(
      updateUser("u1", { role: "ORGANIZER" }, { id: "u1", role: "ADMIN" }),
    ).rejects.toMatchObject({ status: 409 });
    expect(userMocks.update).not.toHaveBeenCalled();
    expect(revokeAllForUserMock).not.toHaveBeenCalled();
  });

  it("generates and persists a temporary password and revokes sessions", async () => {
    const result = await updateUser("u2", { resetPassword: true }, { id: "u1", role: "ADMIN" });
    expect(result.tempPassword).toBeDefined();
    expect(result.tempPassword).toHaveLength(48);
    expect(revokeAllForUserMock).toHaveBeenCalledWith("u2");

    const call = userMocks.update.mock.calls[0] as [
      { where: { id: string }; data: { passwordHash?: string } },
    ];
    const passwordHash = call[0].data.passwordHash;
    expect(passwordHash).toBeDefined();
    expect(await verifyPassword(passwordHash!, result.tempPassword!)).toBe(true);
  });

  it("throws 404 when user does not exist", async () => {
    const error = new Error("Record not found") as Error & { code: string };
    error.code = "P2025";
    userMocks.update.mockRejectedValue(error);

    await expect(
      updateUser("missing", { role: "ADMIN" }, { id: "u1", role: "ADMIN" }),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe("deleteUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes a user with no tournaments", async () => {
    userMocks.findUnique.mockResolvedValue({ id: "u2", _count: { tournaments: 0 } });
    await deleteUser("u2", "u1");
    expect(revokeAllForUserMock).toHaveBeenCalledWith("u2");
    expect(userMocks.delete).toHaveBeenCalledWith({ where: { id: "u2" } });
  });

  it("blocks self-delete", async () => {
    await expect(deleteUser("u1", "u1")).rejects.toMatchObject({ status: 409 });
    expect(userMocks.findUnique).not.toHaveBeenCalled();
  });

  it("blocks deletion when user owns tournaments", async () => {
    userMocks.findUnique.mockResolvedValue({ id: "u2", _count: { tournaments: 3 } });
    await expect(deleteUser("u2", "u1")).rejects.toMatchObject({ status: 409 });
    expect(userMocks.delete).not.toHaveBeenCalled();
  });

  it("throws 404 when user does not exist", async () => {
    userMocks.findUnique.mockResolvedValue(null);
    await expect(deleteUser("missing", "u1")).rejects.toMatchObject({ status: 404 });
  });
});

describe("listAllTournaments", () => {
  it("counts and pages the same tournament creation date range with other filters", async () => {
    tournamentMocks.findMany.mockResolvedValue([]);
    tournamentMocks.count.mockResolvedValue(42);
    const result = await listAllTournaments({
      page: 3,
      take: 10,
      status: "ACTIVE",
      asset: "USDC",
      startDate: "2026-10-01",
      endDate: "2026-10-26",
    });
    const where = {
      status: "ACTIVE",
      asset: "USDC",
      createdAt: { gte: new Date("2026-10-01T00:00:00Z"), lt: new Date("2026-10-27T00:00:00Z") },
    };
    expect(tournamentMocks.count).toHaveBeenCalledWith({ where });
    expect(tournamentMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 20 }),
    );
    expect(result.total).toBe(42);
  });
  it("skips earlier pages without changing tournament filters", async () => {
    tournamentMocks.findMany.mockResolvedValue([]);
    await listAllTournaments({ page: 3, take: 10, status: "ACTIVE", asset: "USDC" });
    expect(tournamentMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 20,
        take: 11,
        where: { status: "ACTIVE", asset: "USDC" },
      }),
    );
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns tournaments with organizer and participant count", async () => {
    tournamentMocks.findMany.mockResolvedValue([mockTournament({ _count: { participants: 5 } })]);

    const { items, nextCursor } = await listAllTournaments({ take: 20 });
    expect(items).toHaveLength(1);
    expect(items[0]!.organizerUsername).toBe("organizer");
    expect(items[0]!.participantCount).toBe(5);
    expect(items[0]!.pool).toBe("500");
    expect(nextCursor).toBeNull();
  });

  it("paginates tournaments", async () => {
    const tournaments = Array.from({ length: 21 }, (_, i) =>
      mockTournament({ id: `t${i}`, _count: { participants: 0 } }),
    );
    tournamentMocks.findMany.mockResolvedValue(tournaments);

    const { items, nextCursor } = await listAllTournaments({ take: 20 });
    expect(items).toHaveLength(20);
    expect(nextCursor).toBe("t19");
  });

  it("combines search across name, game and organizer with status and asset filters", async () => {
    tournamentMocks.findMany.mockResolvedValue([]);
    await listAllTournaments({
      take: 10,
      search: "Cup",
      status: "ACTIVE",
      asset: "USDC",
      cursor: "t9",
    });
    expect(tournamentMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { name: { contains: "Cup", mode: "insensitive" } },
            { gameTitle: { contains: "Cup", mode: "insensitive" } },
            { organizer: { username: { contains: "Cup", mode: "insensitive" } } },
          ],
          status: "ACTIVE",
          asset: "USDC",
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 11,
        cursor: { id: "t9" },
        skip: 1,
      }),
    );
  });

  it.each([
    [{ take: 20, search: "" }, {}],
    [{ take: 20, status: "FINISHED" as const }, { status: "FINISHED" }],
    [{ take: 20, asset: "XLM" as const }, { asset: "XLM" }],
  ])("supports empty filters and individual filters: %j", async (query, where) => {
    tournamentMocks.findMany.mockResolvedValue([]);
    await listAllTournaments(query);
    expect(tournamentMocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
  });

  it("does not skip or repeat tournaments between filtered pages", async () => {
    const tournaments = Array.from({ length: 5 }, (_, i) =>
      mockTournament({ id: `t${i}`, _count: { participants: 0 } }),
    );
    tournamentMocks.findMany.mockImplementation(({ cursor, skip = 0, take }) => {
      const start = cursor ? tournaments.findIndex((t) => t.id === cursor.id) + skip : 0;
      return Promise.resolve(tournaments.slice(start, start + take));
    });
    const first = await listAllTournaments({ take: 2, status: "ACTIVE" });
    const second = await listAllTournaments({
      take: 2,
      status: "ACTIVE",
      cursor: first.nextCursor!,
    });
    const third = await listAllTournaments({
      take: 2,
      status: "ACTIVE",
      cursor: second.nextCursor!,
    });
    expect([...first.items, ...second.items, ...third.items].map((t) => t.id)).toEqual(
      tournaments.map((t) => t.id),
    );
    expect(third.nextCursor).toBeNull();
  });
});

describe("getTournamentAdminDetail", () => {
  it("pages participants and payouts independently while using all participants for the pool", async () => {
    tournamentMocks.findUnique.mockResolvedValue(
      mockTournament({
        _count: { participants: 80 },
        participants: Array.from({ length: 26 }, (_, i) => ({
          playerAddr: `p${i}`,
          joinedAt: new Date(0),
        })),
        payouts: Array.from({ length: 26 }, (_, i) => ({
          rank: i + 1,
          playerAddr: `p${i}`,
          amount: 100n,
        })),
      }),
    );
    const detail = await getTournamentAdminDetail("t1", { participantsPage: 2, payoutsPage: 3 });
    expect(tournamentMocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          participants: expect.objectContaining({ skip: 25, take: 26 }),
          payouts: expect.objectContaining({ skip: 50, take: 26 }),
          _count: { select: { participants: true, payouts: true } },
        }),
      }),
    );
    expect(detail!.participants).toHaveLength(25);
    expect(detail!.payouts).toHaveLength(25);
    expect(detail!.hasMoreParticipants).toBe(true);
    expect(detail!.hasMorePayouts).toBe(true);
    expect(detail!.pool).toBe("8000");
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns tournament detail with organizer and serialized dates", async () => {
    tournamentMocks.findUnique.mockResolvedValue(
      mockTournament({
        deployTxHash: "deploy-tx",
        pendingDeployTxHash: "pending-tx",
        initializeTxHash: null,
        participants: [
          {
            playerAddr: "p1",
            name: "Player",
            email: "private@example.com",
            contactNumber: "+123456789",
            joinedAt: new Date(1000),
            joinTxHash: "tx1",
          },
        ],
        payouts: [{ rank: 1, playerAddr: "p1", amount: BigInt(100), txHash: "tx2" }],
      }),
    );

    const detail = await getTournamentAdminDetail("t1");
    expect(detail).not.toBeNull();
    expect(detail!.organizerUsername).toBe("organizer");
    expect(detail!.participants).toHaveLength(1);
    expect(detail!.participants[0]).toMatchObject({
      email: "private@example.com",
      contactNumber: "+123456789",
    });
    expect(detail!.deployTxHash).toBe("deploy-tx");
    expect(detail!.payouts).toHaveLength(1);
    expect(detail!.pool).toBe("100");
  });

  it("returns null when tournament is not found", async () => {
    tournamentMocks.findUnique.mockResolvedValue(null);
    expect(await getTournamentAdminDetail("missing")).toBeNull();
  });
});

describe("updateTournament", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tournamentMocks.findUnique.mockResolvedValue(mockTournament({ status: "ACTIVE" }));
    tournamentMocks.update.mockResolvedValue({});
  });

  it("updates name and gameTitle", async () => {
    await updateTournament("t1", { name: "New Name", gameTitle: "New Game" }, "admin");
    expect(tournamentMocks.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      data: { name: "New Name", gameTitle: "New Game" },
    });
  });

  it("marks tournament as cancelled in DB only", async () => {
    await updateTournament("t1", { status: "CANCELLED" }, "admin");
    const call = tournamentMocks.update.mock.calls[0] as [
      { where: { id: string }; data: { status: string; cancelledAt: Date } },
    ];
    expect(call[0].data.status).toBe("CANCELLED");
    expect(call[0].data.cancelledAt).toBeInstanceOf(Date);
  });

  it("throws 404 when tournament does not exist", async () => {
    tournamentMocks.findUnique.mockResolvedValue(null);

    await expect(updateTournament("missing", { name: "X" }, "admin")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("throws 409 when tournament is already cancelled", async () => {
    tournamentMocks.findUnique.mockResolvedValue(mockTournament({ status: "CANCELLED" }));

    await expect(updateTournament("t1", { status: "CANCELLED" }, "admin")).rejects.toMatchObject({
      status: 409,
    });
    expect(tournamentMocks.update).not.toHaveBeenCalled();
  });

  it("throws 409 when tournament is finished", async () => {
    tournamentMocks.findUnique.mockResolvedValue(mockTournament({ status: "FINISHED" }));

    await expect(updateTournament("t1", { status: "CANCELLED" }, "admin")).rejects.toMatchObject({
      status: 409,
    });
    expect(tournamentMocks.update).not.toHaveBeenCalled();
  });
});
