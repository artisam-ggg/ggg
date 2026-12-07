import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { revokeAllForUser } from "@/lib/session-store";
import type { AppRole } from "../../../types/next-auth";
import { adminListQuerySchema, adminTournamentDetailQuerySchema } from "@/lib/validation/admin";
import { adminPageOffset } from "@/lib/validation/pagination";
import { utcDateRange } from "@/lib/validation/date-range";
import type {
  AdminListQueryInput,
  AdminTournamentDetailQuery,
  AdminTournamentListQueryInput,
  AdminUserListQueryInput,
  AdminUpdateTournamentInput,
  AdminUpdateUserInput,
} from "@/lib/validation/admin";

function generateTempPassword(): string {
  return randomBytes(24).toString("hex");
}

export async function getAdminOverview(input?: AdminListQueryInput) {
  const q = adminListQuerySchema.parse(input ?? { take: 10 });
  const [userCount, tournamentCount, grouped, users] = await Promise.all([
    prisma.user.count(),
    prisma.tournament.count(),
    prisma.tournament.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.user.findMany({
      select: { id: true, username: true, role: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.take + 1,
      skip: adminPageOffset(q),
    }),
  ]);

  const byStatus: Record<string, number> = {
    DRAFT: 0,
    ACTIVE: 0,
    FINISHED: 0,
    CANCELLED: 0,
  };
  for (const g of grouped) byStatus[g.status] = g._count._all;

  return {
    userCount,
    tournamentCount,
    byStatus,
    users: users.slice(0, q.take).map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
    usersNextCursor: users.length > q.take ? (users[q.take - 1]?.id ?? null) : null,
  };
}

export async function listUsers(q: AdminUserListQueryInput) {
  const where = {
    ...(q.startDate || q.endDate ? { createdAt: utcDateRange(q) } : {}),
    ...(q.search ? { username: { contains: q.search, mode: "insensitive" as const } } : {}),
    ...(q.role ? { role: q.role } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: { id: true, username: true, role: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.take + 1,
      ...(q.page && !q.cursor ? { skip: adminPageOffset(q) } : {}),
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    }),
    prisma.user.count({ where }),
  ]);

  const items = rows.slice(0, q.take).map((u) => ({
    ...u,
    createdAt: u.createdAt.toISOString(),
  }));

  const nextCursor = rows.length > q.take ? (items.at(-1)?.id ?? null) : null;

  return { items, nextCursor, total };
}

export async function getUserAdminDetail(id: string, input?: AdminListQueryInput) {
  const q = input ? adminListQuerySchema.parse(input) : undefined;
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { tournaments: true } },
      tournaments: {
        select: {
          id: true,
          name: true,
          gameTitle: true,
          status: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...(q ? { take: q.take + 1, skip: adminPageOffset(q) } : {}),
      },
    },
  });

  if (!user) return null;

  const { _count, ...details } = user;
  return {
    ...details,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    hasMoreTournaments: !!q && user.tournaments.length > q.take,
    totalTournaments: _count.tournaments,
    tournaments: (q ? user.tournaments.slice(0, q.take) : user.tournaments).map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

export async function updateUser(
  id: string,
  input: AdminUpdateUserInput,
  actor: { id: string; role: AppRole },
): Promise<{ tempPassword?: string }> {
  if (id === actor.id && input.role && input.role !== "ADMIN") {
    throw Object.assign(new Error("Admins cannot demote themselves"), { status: 409 });
  }

  const updateData: { role?: AppRole; passwordHash?: string } = {};
  let tempPassword: string | undefined;

  if (input.role) {
    updateData.role = input.role;
  }

  if (input.resetPassword) {
    tempPassword = generateTempPassword();
    updateData.passwordHash = await hashPassword(tempPassword);
  }

  if (input.role) {
    console.log(`[admin:audit] role changed by ${actor.id}: user ${id} -> ${input.role}`);
  }
  if (input.resetPassword) {
    console.log(`[admin:audit] password reset by ${actor.id}: user ${id}`);
  }

  // Invalidate existing sessions BEFORE persisting the change so a Redis failure
  // cannot leave stale sessions attached to a new role/password.
  if (input.role || input.resetPassword) {
    await revokeAllForUser(id);
  }

  try {
    await prisma.user.update({
      where: { id },
      data: updateData,
    });
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === "P2025") {
      throw Object.assign(new Error("User not found"), { status: 404 });
    }
    throw e;
  }

  return tempPassword ? { tempPassword } : {};
}

export async function deleteUser(id: string, actorId: string) {
  if (id === actorId) {
    throw Object.assign(new Error("Admins cannot delete themselves"), { status: 409 });
  }

  const user = await prisma.user.findUnique({
    where: { id },
    include: { _count: { select: { tournaments: true } } },
  });

  if (!user) {
    throw Object.assign(new Error("User not found"), { status: 404 });
  }

  if (user._count.tournaments > 0) {
    throw Object.assign(
      new Error(
        "Cannot delete a user who owns tournaments. Reassign or remove their tournaments first.",
      ),
      { status: 409 },
    );
  }

  await revokeAllForUser(id);
  await prisma.user.delete({ where: { id } });
  console.log(`[admin:audit] user deleted by ${actorId}: user ${id}`);
}

export async function listAllTournaments(q: AdminTournamentListQueryInput) {
  const where = {
    ...(q.startDate || q.endDate ? { createdAt: utcDateRange(q) } : {}),
    ...(q.search
      ? {
          OR: [
            { name: { contains: q.search, mode: "insensitive" as const } },
            { gameTitle: { contains: q.search, mode: "insensitive" as const } },
            { organizer: { username: { contains: q.search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.asset ? { asset: q.asset } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.tournament.findMany({
      where,
      include: {
        organizer: { select: { id: true, username: true } },
        _count: { select: { participants: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.take + 1,
      ...(q.page && !q.cursor ? { skip: adminPageOffset(q) } : {}),
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    }),
    prisma.tournament.count({ where }),
  ]);

  const items = rows.slice(0, q.take).map((t) => ({
    id: t.id,
    name: t.name,
    gameTitle: t.gameTitle,
    status: t.status,
    asset: t.asset,
    entryFee: t.entryFee.toString(),
    pool: (t.entryFee * BigInt(t._count.participants)).toString(),
    participantCount: t._count.participants,
    organizerId: t.organizerId,
    organizerUsername: t.organizer.username,
    createdAt: t.createdAt.toISOString(),
  }));

  const nextCursor = rows.length > q.take ? (items.at(-1)?.id ?? null) : null;

  return { items, nextCursor, total };
}

export async function getTournamentAdminDetail(id: string, input?: AdminTournamentDetailQuery) {
  const q = input ? adminTournamentDetailQuerySchema.parse(input) : undefined;
  const take = 25;
  const t = await prisma.tournament.findUnique({
    where: { id },
    include: {
      organizer: { select: { id: true, username: true } },
      _count: { select: { participants: true, payouts: true } },
      participants: {
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
        ...(q ? { take: take + 1, skip: (q.participantsPage - 1) * take } : {}),
      },
      payouts: {
        orderBy: [{ rank: "asc" }, { id: "asc" }],
        ...(q ? { take: take + 1, skip: (q.payoutsPage - 1) * take } : {}),
      },
    },
  });

  if (!t) return null;

  const pool = (t.entryFee * BigInt(t._count.participants)).toString();

  return {
    id: t.id,
    name: t.name,
    gameTitle: t.gameTitle,
    status: t.status,
    asset: t.asset,
    entryFee: t.entryFee.toString(),
    distributionBps: t.distributionBps,
    contractId: t.contractId,
    tokenAddr: t.tokenAddr,
    organizerId: t.organizerId,
    organizerUsername: t.organizer.username,
    organizerAddr: t.organizerAddr,
    refereeAddr: t.refereeAddr,
    coverImageKey: t.coverImageKey,
    pool,
    deployTxHash: t.deployTxHash,
    pendingDeployTxHash: t.pendingDeployTxHash,
    initializeTxHash: t.initializeTxHash,
    hasMoreParticipants: !!q && t.participants.length > take,
    hasMorePayouts: !!q && t.payouts.length > take,
    totalParticipants: t._count.participants,
    totalPayouts: t._count.payouts,
    participants: (q ? t.participants.slice(0, take) : t.participants).map((p) => ({
      playerAddr: p.playerAddr,
      name: p.name,
      email: p.email,
      contactNumber: p.contactNumber,
      joinedAt: p.joinedAt.toISOString(),
      joinTxHash: p.joinTxHash,
    })),
    payouts: (q ? t.payouts.slice(0, take) : t.payouts).map((p) => ({
      rank: p.rank,
      playerAddr: p.playerAddr,
      amount: p.amount.toString(),
      txHash: p.txHash,
    })),
    createdAt: t.createdAt.toISOString(),
    finalizedAt: t.finalizedAt?.toISOString() ?? null,
    cancelledAt: t.cancelledAt?.toISOString() ?? null,
  };
}

export async function updateTournament(
  id: string,
  input: AdminUpdateTournamentInput,
  actorId: string,
) {
  const tournament = await prisma.tournament.findUnique({
    where: { id },
    select: { status: true },
  });

  if (!tournament) {
    throw Object.assign(new Error("Tournament not found"), { status: 404 });
  }

  const data: { name?: string; gameTitle?: string; status?: "CANCELLED"; cancelledAt?: Date } = {};

  if (input.name) data.name = input.name;
  if (input.gameTitle) data.gameTitle = input.gameTitle;
  if (input.status === "CANCELLED") {
    if (tournament.status === "CANCELLED") {
      throw Object.assign(new Error("Tournament is already cancelled"), { status: 409 });
    }
    if (tournament.status === "FINISHED") {
      throw Object.assign(new Error("Cannot cancel a finished tournament"), { status: 409 });
    }
    data.status = "CANCELLED";
    data.cancelledAt = new Date();
  }

  await prisma.tournament.update({ where: { id }, data });

  if (input.name || input.gameTitle) {
    console.log(`[admin:audit] tournament metadata updated by ${actorId}: tournament ${id}`, {
      name: input.name,
      gameTitle: input.gameTitle,
    });
  }
  if (input.status === "CANCELLED") {
    console.log(`[admin:audit] tournament cancelled by ${actorId}: tournament ${id}`);
  }
}
