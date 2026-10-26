import "server-only";
import { prisma } from "@/lib/db";
import { EventType } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/auth-guards";
import {
  adminActivityQuerySchema,
  analyticsCursorSchema,
  decodeAnalyticsCursor,
  activityDateRange,
  type AdminActivityQuery,
} from "@/lib/validation/admin-activity";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { listWalletSignups } from "./wallet-signups";
import { adminPageOffset } from "@/lib/validation/pagination";

export interface AdminActivityItem {
  id: string;
  timestamp: string;
  activity: string;
  walletAddress: string | null;
  role: string | null;
  username: string | null;
  email: string | null;
  contactNumber: string | null;
  status: string;
  tournamentId: string | null;
  tournamentName: string | null;
  txHash: string | null;
  details: string | null;
}

export interface AdminActivityPage {
  items: AdminActivityItem[];
  nextCursor: string | null;
  notice?: string;
  available?: boolean;
}

const tournamentSelect = { id: true, name: true, status: true } as const;

function paginate<T>(rows: T[], take: number, id: (row: T) => string) {
  const items = rows.slice(0, take);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > take && last ? id(last) : null };
}

/** Private data boundary shared by the page and API. Never authorize with a client role. */
export async function getAdminActivity(input: AdminActivityQuery): Promise<AdminActivityPage> {
  const user = await requireUser("ADMIN", false);
  const q = adminActivityQuerySchema.parse(input);
  if (q.source === "wallets") return listWalletSignups(q);
  if (q.source === "analytics") {
    const limit = await rateLimit(`admin:posthog:${user.id}`, { limit: 20, windowSec: 60 });
    if (!limit.ok)
      return {
        items: [],
        nextCursor: null,
        notice: "Too many analytics requests. Please try again later.",
        available: false,
      };
    return getAnalyticsActivity(q);
  }

  const search = { contains: q.search, mode: "insensitive" as const };
  const dateRange = activityDateRange(q);
  const selected = (values: string[], value: string) => !values.length || values.includes(value);
  if (q.source === "registrations" || q.source === "submissions") {
    const submission = q.source === "submissions";
    if (
      !selected(q.role, "PLAYER") ||
      !selected(q.status, submission ? "SUBMITTED" : "CONFIRMED") ||
      !selected(q.activity, submission ? "JOIN_SUBMITTED" : "REGISTERED")
    ) {
      return { items: [], nextCursor: null };
    }
  }
  const page = {
    take: q.take + 1,
    ...(q.page && !q.cursor ? { skip: adminPageOffset(q) } : {}),
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  };

  if (q.source === "events") {
    if (!selected(q.status, "CONFIRMED")) return { items: [], nextCursor: null };
    const types = Object.values(EventType).filter((type) => selected(q.activity, type));
    if (!types.length) return { items: [], nextCursor: null };
    let cursor = q.cursor;
    let remaining = q.role.length ? adminPageOffset(q) : 0;
    let offset = q.role.length ? 0 : adminPageOffset(q);
    const matches: AdminActivityItem[] = [];
    const seen = new Set<string>();
    do {
      const rows = await prisma.contractEvent.findMany({
        take: q.take + 1,
        ...(offset ? { skip: offset } : {}),
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        where: {
          createdAt: dateRange,
          type: { in: types },
          ...(q.search
            ? {
                OR: [
                  { txHash: search },
                  { tournamentId: search },
                  { tournament: { name: search } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          createdAt: true,
          type: true,
          txHash: true,
          ledger: true,
          payload: true,
          tournament: { select: tournamentSelect },
        },
      });
      const items = rows.map((r): AdminActivityItem => {
        const payload = z
          .object({
            player: z.string().optional(),
            organizer: z.string().optional(),
            amount: z.string().optional(),
            winners: z.array(z.string()).optional(),
          })
          .safeParse(r.payload);
        const data = payload.success ? payload.data : {};
        return {
          id: r.id,
          timestamp: r.createdAt.toISOString(),
          activity: r.type,
          walletAddress: data.player ?? data.organizer ?? null,
          role: data.player
            ? "PLAYER"
            : data.organizer
              ? "ORGANIZER"
              : r.type === "FINALIZED"
                ? "REFEREE"
                : null,
          username: null,
          email: null,
          contactNumber: null,
          status: "CONFIRMED",
          tournamentId: r.tournament.id,
          tournamentName: r.tournament.name,
          txHash: r.txHash,
          details:
            [
              r.ledger === null ? null : `Ledger ${r.ledger}`,
              data.amount ? `Amount (base units): ${data.amount}` : null,
              data.winners ? `Winners: ${data.winners.join(", ")}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || null,
        };
      });
      const filtered = items.filter((item) => selected(q.role, item.role ?? "UNKNOWN"));
      const skipped = Math.min(remaining, filtered.length);
      remaining -= skipped;
      matches.push(...filtered.slice(skipped));
      // Roles come from validated event payloads. Scan until we have a full filtered
      // page plus lookahead, so sparse role matches never disappear between pages.
      if (rows.length <= q.take || matches.length > q.take) break;
      const last = rows.at(-1)!;
      if (seen.has(last.id)) throw new Error("Unable to paginate contract events");
      seen.add(last.id);
      cursor = last.id;
      offset = 0;
    } while (true);
    return paginate(matches, q.take, (item) => item.id);
  }

  const where = q.search
    ? {
        OR: [
          { playerAddr: search },
          { name: search },
          { email: search },
          { contactNumber: search },
          { tournamentId: search },
          { tournament: { name: search } },
          { joinTxHash: search },
        ],
      }
    : {};
  const select = {
    playerAddr: true,
    name: true,
    email: true,
    contactNumber: true,
    tournament: { select: tournamentSelect },
  } as const;

  if (q.source === "submissions") {
    const rows = await prisma.joinSubmission.findMany({
      take: q.take + 1,
      ...(q.page && !q.cursor ? { skip: adminPageOffset(q) } : {}),
      ...(q.cursor ? { cursor: { txHash: q.cursor }, skip: 1 } : {}),
      // Keep model-specific transaction fields out of the shared Prisma where type.
      where: {
        submittedAt: dateRange,
        ...(q.search
          ? {
              OR: [
                { playerAddr: search },
                { name: search },
                { email: search },
                { contactNumber: search },
                { tournamentId: search },
                { tournament: { name: search } },
                { txHash: search },
              ],
            }
          : {}),
      },
      orderBy: [{ submittedAt: "desc" }, { txHash: "desc" }],
      select: { ...select, txHash: true, submittedAt: true },
    });
    const result = paginate(rows, q.take, (r) => r.txHash);
    return {
      ...result,
      items: result.items.map((r) => ({
        id: r.txHash,
        timestamp: r.submittedAt.toISOString(),
        activity: "JOIN_SUBMITTED",
        walletAddress: r.playerAddr,
        role: "PLAYER",
        username: r.name,
        email: r.email,
        contactNumber: r.contactNumber,
        status: "SUBMITTED",
        tournamentId: r.tournament.id,
        tournamentName: r.tournament.name,
        txHash: r.txHash,
        details: `Tournament: ${r.tournament.status}`,
      })),
    };
  }

  const rows = await prisma.participant.findMany({
    ...page,
    where: { ...where, joinedAt: dateRange },
    orderBy: [{ joinedAt: "desc" }, { id: "desc" }],
    select: { ...select, id: true, joinedAt: true, joinTxHash: true },
  });
  const result = paginate(rows, q.take, (r) => r.id);
  return {
    ...result,
    items: result.items.map((r) => ({
      id: r.id,
      timestamp: r.joinedAt.toISOString(),
      activity: "REGISTERED",
      walletAddress: r.playerAddr,
      role: "PLAYER",
      username: r.name,
      email: r.email,
      contactNumber: r.contactNumber,
      status: "CONFIRMED",
      tournamentId: r.tournament.id,
      tournamentName: r.tournament.name,
      txHash: r.joinTxHash,
      details: `Tournament: ${r.tournament.status}`,
    })),
  };
}

const textCell = z.string().max(2000).nullable();
const analyticsRowSchema = z.tuple([
  analyticsCursorSchema.shape.timestamp,
  analyticsCursorSchema.shape.id,
  z.string(),
  textCell,
  textCell,
  textCell,
  textCell,
  textCell,
  textCell,
  textCell,
  textCell,
  textCell,
]);
const analyticsResultSchema = z.object({ results: z.array(analyticsRowSchema).max(101) });

async function getAnalyticsActivity(q: AdminActivityQuery): Promise<AdminActivityPage> {
  if (!env.POSTHOG_PERSONAL_API_KEY || !env.POSTHOG_PROJECT_ID) {
    return {
      items: [],
      nextCursor: null,
      notice:
        "PostHog activity is not configured. Database activity is available in the other tabs.",
      available: false,
    };
  }
  const cursor = q.cursor ? decodeAnalyticsCursor(q.cursor) : null;
  if (cursor && !cursor.success) throw new Error("Invalid analytics cursor");
  // Cursor fields accept only timestamps and UUIDs, and all numeric values are Zod-bounded.
  // Never accept SQL, arbitrary properties, hosts, or upstream pagination URLs from a client.
  const before = cursor?.success
    ? `AND (timestamp < '${cursor.data.timestamp}' OR (timestamp = '${cursor.data.timestamp}' AND uuid < '${cursor.data.id}'))`
    : "";
  const values: Record<string, string> = {};
  const conditions: string[] = [];
  const dates = activityDateRange(q);
  if (dates.gte) {
    values.startDate = `${q.startDate} 00:00:00`;
    conditions.push("timestamp >= toDateTime({startDate}, 'UTC')");
  }
  if (dates.lt) {
    values.endDate = dates.lt.toISOString().slice(0, 19).replace("T", " ");
    conditions.push("timestamp < toDateTime({endDate}, 'UTC')");
  }
  if (!q.startDate && !q.endDate) conditions.push(`timestamp >= now() - INTERVAL ${q.days} DAY`);
  for (const [key, expression] of [
    ["activity", "event"],
    ["role", "coalesce(properties.role, 'UNKNOWN')"],
    ["status", "coalesce(properties.status, 'REPORTED')"],
  ] as const) {
    if (q[key].length) {
      const placeholders = q[key].map((value, index) => {
        const name = `${key}${index}`;
        values[name] = value;
        return `{${name}}`;
      });
      conditions.push(`${expression} IN (${placeholders.join(", ")})`);
    }
  }
  if (q.search) {
    values.search = q.search;
    conditions.push(
      `(${[
        "event",
        "properties.wallet_address",
        "coalesce(properties.username, person.properties.username)",
        "properties.email",
        "properties.contact_number",
        "properties.tournament_id",
        "properties.tx_hash",
      ]
        .map((field) => `positionCaseInsensitive(toString(coalesce(${field}, '')), {search}) > 0`)
        .join(" OR ")})`,
    );
  }
  try {
    const response = await fetch(
      `${env.POSTHOG_API_HOST}/api/projects/${encodeURIComponent(env.POSTHOG_PROJECT_ID)}/query/`,
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Bearer ${env.POSTHOG_PERSONAL_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "GGG private admin activity",
          query: {
            kind: "HogQLQuery",
            values,
            query: `SELECT toString(timestamp), toString(uuid), event, properties.wallet_address,
          properties.role, coalesce(properties.username, person.properties.username), properties.email,
          properties.contact_number, properties.status, properties.tournament_id,
          properties.tx_hash, properties.transaction_type
          FROM events WHERE ${conditions.length ? conditions.join(" AND ") : "1 = 1"} ${before}
          ORDER BY timestamp DESC, uuid DESC LIMIT ${q.take + 1}${adminPageOffset(q) ? ` OFFSET ${adminPageOffset(q)}` : ""}`,
          },
        }),
      },
    );
    if (!response.ok) throw new Error("Analytics unavailable");
    // Return only named fields. Never forward PostHog metadata, raw properties, or error bodies.
    const { results } = analyticsResultSchema.parse(await response.json());
    const result = paginate(results, q.take, (r) =>
      Buffer.from(JSON.stringify({ timestamp: r[0], id: r[1] })).toString("base64url"),
    );
    return {
      ...result,
      items: result.items.map((r) => ({
        timestamp: r[0],
        id: r[1],
        activity: r[2],
        walletAddress: r[3],
        role: r[4],
        username: r[5],
        email: r[6],
        contactNumber: r[7],
        status: r[8] ?? "REPORTED",
        tournamentId: r[9],
        tournamentName: null,
        txHash: r[10],
        details: r[11],
      })),
      notice:
        "PostHog events reflect consented analytics and may be delayed or incomplete. They are not proof of an on-chain transaction.",
    };
  } catch {
    return {
      items: [],
      nextCursor: null,
      notice:
        "PostHog activity is temporarily unavailable. Database activity is still available in the other tabs.",
      available: false,
    };
  }
}
