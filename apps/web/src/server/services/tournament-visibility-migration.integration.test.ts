// Month 2 #439: the Listed/Unlisted migration against a real Postgres.
// Down and up run inside one transaction that is always rolled back, so the
// shared test database is left exactly as `prisma migrate deploy` made it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";

const MIGRATION_DIR = new URL(
  "../../../prisma/migrations/20261214000000_tournament_visibility/",
  import.meta.url,
);
const PREFIX = "it_visibility_";

function statements(file: string): string[] {
  return readFileSync(fileURLToPath(new URL(file, MIGRATION_DIR)), "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((sql) => sql.trim())
    .filter(Boolean);
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function tournamentColumns(tx: Tx): Promise<string[]> {
  const rows = await tx.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'Tournament' AND column_name IN ('visibility', 'organizerPublicName')
    ORDER BY column_name`;
  return rows.map((row) => row.column_name);
}

async function visibilityTypeExists(tx: Tx): Promise<boolean> {
  const rows = await tx.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM pg_type WHERE typname = 'TournamentVisibility'`;
  return rows[0]!.n > 0n;
}

class Rollback extends Error {}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("20261214000000_tournament_visibility", () => {
  it("is reversible: down removes the column and enum, up restores them with UNLISTED defaults", async () => {
    const up = statements("migration.sql");
    const down = statements("down.sql");
    expect(up.length).toBeGreaterThan(0);
    expect(down.length).toBeGreaterThan(0);

    let checked = false;
    await expect(
      prisma.$transaction(
        async (tx) => {
          const organizer = await tx.user.create({
            data: { username: `${PREFIX}${Date.now()}`, passwordHash: "x" },
          });
          const legacy = await tx.tournament.create({
            data: {
              name: `${PREFIX}legacy`,
              gameTitle: "SF6",
              entryFee: 1n,
              distributionBps: [10_000],
              organizerId: organizer.id,
              organizerAddr: "GORG",
              refereeAddr: "GREF",
              visibility: "LISTED",
              organizerPublicName: "Host",
            },
          });
          expect(await tournamentColumns(tx)).toEqual(["organizerPublicName", "visibility"]);

          for (const sql of down) await tx.$executeRawUnsafe(sql);
          expect(await tournamentColumns(tx)).toEqual([]);
          expect(await visibilityTypeExists(tx)).toBe(false);
          // Rows survive the rollback; only the new fields are dropped.
          const survived = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM "Tournament" WHERE id = ${legacy.id}`;
          expect(survived).toHaveLength(1);

          for (const sql of up) await tx.$executeRawUnsafe(sql);
          expect(await tournamentColumns(tx)).toEqual(["organizerPublicName", "visibility"]);
          expect(await visibilityTypeExists(tx)).toBe(true);
          // A pre-existing tournament comes back UNLISTED with no public name.
          const restored = await tx.$queryRaw<
            { visibility: string; organizerPublicName: string | null }[]
          >`SELECT visibility::text AS visibility, "organizerPublicName"
            FROM "Tournament" WHERE id = ${legacy.id}`;
          expect(restored).toEqual([{ visibility: "UNLISTED", organizerPublicName: null }]);
          checked = true;
          throw new Rollback();
        },
        { timeout: 20_000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);
    expect(checked).toBe(true);
  });

  it("defaults tournaments created without a choice to UNLISTED", async () => {
    let checked = false;
    await expect(
      prisma.$transaction(async (tx) => {
        const organizer = await tx.user.create({
          data: { username: `${PREFIX}${Date.now()}_d`, passwordHash: "x" },
        });
        const tournament = await tx.tournament.create({
          data: {
            name: `${PREFIX}default`,
            gameTitle: "SF6",
            entryFee: 1n,
            distributionBps: [10_000],
            organizerId: organizer.id,
            organizerAddr: "GORG",
            refereeAddr: "GREF",
          },
        });
        expect(tournament.visibility).toBe("UNLISTED");
        expect(tournament.organizerPublicName).toBeNull();
        checked = true;
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
    expect(checked).toBe(true);
  });
});
