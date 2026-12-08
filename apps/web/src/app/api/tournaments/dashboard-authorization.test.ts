// Month 2 #435: anonymous and non-owner access to the organizer dashboard APIs.
// The real auth guard and the real list service run here; only the session
// lookup and the database are stubbed, so each 401/403/404/400 comes from the
// production checks rather than from a mocked guard.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { session, sessionValid, store } = vi.hoisted(() => ({
  session: {
    current: null as null | { user: { id: string; username: string; role: string }; sid: string },
  },
  sessionValid: { current: true },
  store: {
    tournaments: [] as { id: string; organizerId: string }[],
  },
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => session.current) }));
vi.mock("@/lib/session-store", () => ({
  isSessionValid: vi.fn(async () => sessionValid.current),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));
vi.mock("@/lib/env", () => ({
  env: { APP_URL: "http://localhost:3000", STELLAR_NETWORK: "testnet" },
}));

// A tiny in-memory table that honours the owner scope the service sends.
function matches(
  where: Record<string, unknown>,
  row: { id: string; organizerId: string },
): boolean {
  if (Array.isArray(where.AND)) {
    return (where.AND as Record<string, unknown>[]).every((part) => matches(part, row));
  }
  if (where.organizerId !== undefined && where.organizerId !== row.organizerId) return false;
  if (where.id !== undefined && where.id !== row.id) return false;
  return true;
}
const asListRow = (row: { id: string; organizerId: string }) => ({
  ...row,
  name: `Cup ${row.id}`,
  gameTitle: "SF6",
  status: "ACTIVE",
  asset: "XLM",
  entryFee: 10_000_000n,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  settlementDeadline: null,
  deadlineConfirmedAt: null,
  maxParticipants: 100,
  coverImageKey: null,
  participants: [],
  payouts: [],
  events: [],
  _count: { participants: 0 },
});

vi.mock("@/lib/db", () => ({
  prisma: {
    tournament: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        store.tournaments.filter((row) => matches(where, row)).map(asListRow),
      ),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const row = store.tournaments.find((r) => matches(where, r));
        return row ? { id: row.id } : null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.tournaments.find((r) => r.id === where.id);
        return row ? { organizerId: row.organizerId } : null;
      }),
    },
    participant: { findMany: vi.fn(async () => []) },
    user: { findUnique: vi.fn() },
  },
}));

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { GET as listRoute } from "./route";
import { GET as participantsRoute } from "./[id]/organizer-participants/route";

const OWNER = { id: "owner_1", username: "owner", role: "ORGANIZER" };
const OTHER = { id: "other_1", username: "other", role: "ORGANIZER" };

const signIn = (user: typeof OWNER | null) => {
  session.current = user ? { user, sid: `sid_${user.id}` } : null;
};
const list = (query = "") =>
  listRoute(new Request(`http://localhost/api/tournaments${query}`) as unknown as NextRequest);
const participants = (id: string) =>
  participantsRoute(new Request(`http://localhost/api/tournaments/${id}/organizer-participants`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  sessionValid.current = true;
  store.tournaments = [
    { id: "owned_a", organizerId: OWNER.id },
    { id: "owned_b", organizerId: OWNER.id },
    { id: "foreign_a", organizerId: OTHER.id },
  ];
});

describe("GET /api/tournaments (organizer dashboard list)", () => {
  it("rejects an anonymous request with 401 and never queries tournaments", async () => {
    signIn(null);
    const res = await list();
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHORIZED");
    expect(prisma.tournament.findMany).not.toHaveBeenCalled();
  });

  it("rejects a revoked session (cookie still present) with 401", async () => {
    signIn(OWNER);
    sessionValid.current = false;
    const res = await list();
    expect(res.status).toBe(401);
    expect(prisma.tournament.findMany).not.toHaveBeenCalled();
  });

  it("lists only the session user's tournaments for every sort", async () => {
    signIn(OTHER);
    for (const sort of ["created_desc", "deadline_asc", "prize_desc", "status_asc"]) {
      const res = await list(`?sort=${sort}`);
      expect(res.status).toBe(200);
      const ids = (await res.json()).data.items.map((item: { id: string }) => item.id);
      expect(ids).toEqual(["foreign_a"]);
    }
  });

  it("ignores an organizerId smuggled into the query string", async () => {
    signIn(OTHER);
    const res = await list(`?organizerId=${OWNER.id}`);
    const ids = (await res.json()).data.items.map((item: { id: string }) => item.id);
    expect(ids).toEqual(["foreign_a"]);
  });

  it.each(["created_desc", "deadline_asc"])(
    "answers another organizer's tournament ID as a cursor (%s) exactly like an unknown ID",
    async (sort) => {
      signIn(OTHER);
      const foreign = await list(`?sort=${sort}&cursor=owned_a`);
      const unknown = await list(`?sort=${sort}&cursor=does_not_exist`);
      expect(foreign.status).toBe(400);
      expect(unknown.status).toBe(400);
      expect(await foreign.json()).toEqual(await unknown.json());
    },
  );

  it("still pages the owner's own cursor", async () => {
    signIn(OWNER);
    const res = await list("?take=1&cursor=owned_a&sort=created_asc");
    expect(res.status).toBe(200);
  });
});

describe("GET /api/tournaments/[id]/organizer-participants", () => {
  it("rejects an anonymous request with 401", async () => {
    signIn(null);
    const res = await participants("owned_a");
    expect(res.status).toBe(401);
    expect(prisma.participant.findMany).not.toHaveBeenCalled();
  });

  it("rejects another organizer with 403 and never reads participant contacts", async () => {
    signIn(OTHER);
    const res = await participants("owned_a");
    expect(res.status).toBe(403);
    expect(prisma.participant.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 for a tournament that does not exist", async () => {
    signIn(OWNER);
    const res = await participants("missing");
    expect(res.status).toBe(404);
  });

  it("serves the owner", async () => {
    signIn(OWNER);
    const res = await participants("owned_a");
    expect(res.status).toBe(200);
    expect(prisma.participant.findMany).toHaveBeenCalledTimes(1);
  });
});
