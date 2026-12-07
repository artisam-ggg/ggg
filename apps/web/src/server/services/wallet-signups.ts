import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { walletSignupSchema, type WalletSignupInput } from "@/lib/validation/wallet-signup";
import { requireUser } from "@/lib/auth-guards";
import {
  adminActivityQuerySchema,
  activityDateRange,
  type AdminActivityQuery,
} from "@/lib/validation/admin-activity";
import type { AdminActivityPage } from "./admin-activity";
import { adminPageOffset } from "@/lib/validation/pagination";

// Include ledger-backed historical/future activity directly: no analytics consent,
// backfill job, or duplicate identity table is needed for on-chain participants.
const walletIdentities = Prisma.sql`
  WITH observations AS (
    SELECT w."walletAddress" AS address, w."firstSeenAt" AS first_seen, w."lastSeenAt" AS last_seen,
      r.role, n.network, false AS confirmed
    FROM "WalletSignup" w
    LEFT JOIN LATERAL unnest(w.roles) r(role) ON true
    LEFT JOIN LATERAL unnest(w.networks) n(network) ON true
    UNION ALL
    SELECT "playerAddr", "joinedAt", "joinedAt", 'PLAYER', NULL, true FROM "Participant"
    UNION ALL
    SELECT "organizerAddr", "createdAt", COALESCE("finalizedAt", "cancelledAt", "createdAt"), 'ORGANIZER', NULL, true
      FROM "Tournament" WHERE "deployTxHash" IS NOT NULL
    UNION ALL
    SELECT "refereeAddr", "finalizedAt", "finalizedAt", 'REFEREE', NULL, true
      FROM "Tournament" WHERE "finalizedAt" IS NOT NULL
    UNION ALL
    SELECT COALESCE(e.payload->>'player', e.payload->>'organizer'), e."createdAt", e."createdAt",
      CASE WHEN e.payload->>'player' IS NOT NULL THEN 'PLAYER' ELSE 'ORGANIZER' END, NULL, true
      FROM "ContractEvent" e WHERE COALESCE(e.payload->>'player', e.payload->>'organizer') IS NOT NULL
  ), identities AS (
    SELECT address, min(first_seen) AS first_seen, max(last_seen) AS last_seen,
      COALESCE(array_agg(DISTINCT role ORDER BY role) FILTER (WHERE role IS NOT NULL AND role <> 'UNKNOWN'), ARRAY[]::text[]) AS roles,
      COALESCE(array_agg(DISTINCT network ORDER BY network) FILTER (WHERE network IS NOT NULL), ARRAY[]::text[]) AS networks,
      bool_or(confirmed) AS confirmed
    FROM observations WHERE address ~ '^G[A-Z2-7]{55}$' GROUP BY address
  ), profiles AS (
    SELECT i.*,
      COALESCE((SELECT p.name FROM "Participant" p WHERE p."playerAddr" = i.address AND NULLIF(p.name, '') IS NOT NULL ORDER BY p."joinedAt" DESC, p.id DESC LIMIT 1),
        (SELECT u.username FROM "Tournament" t JOIN "User" u ON u.id = t."organizerId" WHERE t."organizerAddr" = i.address AND t."deployTxHash" IS NOT NULL ORDER BY t."createdAt" DESC, t.id DESC LIMIT 1)) AS username,
      (SELECT p.email FROM "Participant" p WHERE p."playerAddr" = i.address AND NULLIF(p.email, '') IS NOT NULL ORDER BY p."joinedAt" DESC, p.id DESC LIMIT 1) AS email,
      (SELECT p."contactNumber" FROM "Participant" p WHERE p."playerAddr" = i.address AND NULLIF(p."contactNumber", '') IS NOT NULL ORDER BY p."joinedAt" DESC, p.id DESC LIMIT 1) AS contact_number,
      (SELECT history.hash FROM (
        SELECT e."txHash" AS hash, e."createdAt" AS seen FROM "ContractEvent" e JOIN "Tournament" t ON t.id = e."tournamentId"
          WHERE e."txHash" IS NOT NULL AND (e.payload->>'player' = i.address OR e.payload->>'organizer' = i.address OR (e.type = 'FINALIZED' AND t."refereeAddr" = i.address))
        UNION ALL SELECT p."joinTxHash", p."joinedAt" FROM "Participant" p WHERE p."playerAddr" = i.address AND p."joinTxHash" IS NOT NULL
        UNION ALL SELECT t."deployTxHash", t."createdAt" FROM "Tournament" t WHERE t."organizerAddr" = i.address AND t."deployTxHash" IS NOT NULL
      ) history ORDER BY history.seen DESC, history.hash DESC LIMIT 1) AS tx_hash
    FROM identities i
  )
`;

interface WalletProfileRow {
  address: string;
  first_seen: Date;
  last_seen: Date;
  roles: string[];
  networks: string[];
  confirmed: boolean;
  username: string | null;
  email: string | null;
  contact_number: string | null;
  tx_hash: string | null;
}

export async function recordWalletSignup(input: WalletSignupInput): Promise<{ created: boolean }> {
  const data = walletSignupSchema.parse(input);
  const network = data.network.toLowerCase();
  // One atomic conflict-safe upsert: simultaneous requests create exactly one signup.
  // Names/contacts/account roles cannot be supplied through this public endpoint.
  const rows = await prisma.$queryRaw<{ created: boolean }[]>(Prisma.sql`
    WITH known AS (SELECT EXISTS(SELECT 1 FROM "Participant" WHERE "playerAddr" = ${data.walletAddress}
      UNION ALL SELECT 1 FROM "Tournament" WHERE "organizerAddr" = ${data.walletAddress} AND "deployTxHash" IS NOT NULL
      UNION ALL SELECT 1 FROM "Tournament" WHERE "refereeAddr" = ${data.walletAddress} AND "finalizedAt" IS NOT NULL
      UNION ALL SELECT 1 FROM "ContractEvent" WHERE payload->>'player' = ${data.walletAddress} OR payload->>'organizer' = ${data.walletAddress}) AS present),
    saved AS (
      INSERT INTO "WalletSignup" ("walletAddress", roles, networks) VALUES (${data.walletAddress}, ARRAY[${data.role}], ARRAY[${network}])
      ON CONFLICT ("walletAddress") DO UPDATE SET "lastSeenAt" = CURRENT_TIMESTAMP,
        roles = ARRAY(SELECT DISTINCT unnest("WalletSignup".roles || EXCLUDED.roles)),
        networks = ARRAY(SELECT DISTINCT unnest("WalletSignup".networks || EXCLUDED.networks))
      RETURNING (xmax = 0) AS inserted
    ) SELECT (saved.inserted AND NOT known.present) AS created FROM saved, known
  `);
  return { created: rows[0]?.created === true };
}

export async function listWalletSignups(
  input: AdminActivityQuery,
  { includeTotal = false } = {},
): Promise<AdminActivityPage> {
  await requireUser("ADMIN", false);
  const q = adminActivityQuerySchema.parse(input);
  if (q.activity.length && !q.activity.includes("WALLET_SIGNUP"))
    return { items: [], nextCursor: null, ...(includeTotal ? { total: 0 } : {}) };
  const dates = activityDateRange(q);
  const roles = Prisma.sql`ARRAY[${Prisma.join(q.role.length ? q.role : [""])}]::text[]`;
  // Escape LIKE metacharacters so a search is a literal substring, never a pattern.
  const search = `%${q.search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
  const where = Prisma.sql`
      (${q.search} = '' OR address ILIKE ${search} OR username ILIKE ${search} OR email ILIKE ${search} OR contact_number ILIKE ${search} OR tx_hash ILIKE ${search})
      AND (${dates.gte ?? null}::timestamptz IS NULL OR first_seen >= ${dates.gte ?? null})
      AND (${dates.lt ?? null}::timestamptz IS NULL OR first_seen < ${dates.lt ?? null})
      AND (${q.role.length} = 0 OR roles && ${roles} OR (${q.role.includes("UNKNOWN")} AND cardinality(roles) = 0))
      AND (${q.status.length} = 0 OR (confirmed AND ${q.status.includes("ON_CHAIN_ACTIVITY")}) OR (NOT confirmed AND ${q.status.includes("CONNECTED")}))
  `;
  const [rows, counts] = await Promise.all([
    prisma.$queryRaw<WalletProfileRow[]>(Prisma.sql`${walletIdentities}
    SELECT * FROM profiles WHERE ${where}
      AND (${q.cursor ?? null}::text IS NULL OR address > ${q.cursor ?? null})
    ORDER BY address ASC LIMIT ${q.take + 1} OFFSET ${adminPageOffset(q)}
  `),
    includeTotal
      ? prisma.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`${walletIdentities} SELECT count(*) AS total FROM profiles WHERE ${where}`,
        )
      : undefined,
  ]);
  const visible = rows.slice(0, q.take);
  return {
    ...(counts ? { total: Number(counts[0]?.total ?? 0n) } : {}),
    items: visible.map((row) => ({
      id: row.address,
      timestamp: row.first_seen.toISOString(),
      activity: "WALLET_SIGNUP",
      walletAddress: row.address,
      role: row.roles.join(", ") || "UNKNOWN",
      username: row.username,
      email: row.email,
      contactNumber: row.contact_number,
      status: row.confirmed ? "ON_CHAIN_ACTIVITY" : "CONNECTED",
      txHash: row.tx_hash,
      tournamentId: null,
      tournamentName: null,
      details: `First seen: ${row.first_seen.toISOString()} | Last seen: ${row.last_seen.toISOString()} | Networks: ${row.networks.join(", ") || "not recorded"}`,
    })),
    nextCursor: rows.length > q.take ? (visible.at(-1)?.address ?? null) : null,
    notice:
      "One signup per wallet address. Names and contacts show the latest provided values. A reported connection does not verify wallet ownership or grant account permissions.",
  };
}

export async function getWalletSignupOverview() {
  await requireUser("ADMIN", false);
  const [row] = await prisma.$queryRaw<
    { total: bigint; confirmed: bigint }[]
  >(Prisma.sql`${walletIdentities}
    SELECT count(*) AS total, count(*) FILTER (WHERE confirmed) AS confirmed FROM identities
  `);
  return { total: Number(row?.total ?? 0n), confirmed: Number(row?.confirmed ?? 0n) };
}
