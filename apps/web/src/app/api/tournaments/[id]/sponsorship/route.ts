import { type NextRequest } from "next/server";
import { z } from "zod";
import { ok, err } from "@/lib/api";
import { requireUser, AuthError } from "@/lib/auth-guards";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { sponsorshipActionSchema, tournamentParamsSchema } from "@/lib/validation/tournament";
import { buildSponsorship } from "@/server/services/tournaments";
import { prisma } from "@/lib/db";
import { requireCurrentEscrow } from "@/lib/stellar/escrow-sdk";
import { EscrowSdkError } from "@goodgameguild/escrow-sdk";

type Ctx = { params: Promise<{ id: string }> };

function failure(error: unknown): Response {
  if (error instanceof AuthError) return err("FORBIDDEN", error.message, error.status);
  if (error instanceof CsrfError)
    return err("CSRF_VIOLATION", "Cross-origin request rejected", 403);
  if (error instanceof EscrowSdkError) return err(error.code, error.message, 422);
  if (error instanceof Error && "status" in error) {
    const status = (error as Error & { status: number }).status;
    return err(
      status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" : "CONFLICT",
      error.message,
      status,
    );
  }
  return err("INTERNAL_ERROR", "Could not prepare or check sponsorship", 500);
}

export async function POST(req: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    assertSameOrigin(req);
    const user = await requireUser("ORGANIZER", false);
    const params = tournamentParamsSchema.safeParse(await ctx.params);
    if (!params.success) return err("INVALID_REQUEST", "Invalid tournament", 400);
    const limit = await rateLimit(`sponsorship:${user.id}`, { limit: 10, windowSec: 60 });
    if (!limit.ok) return err("TOO_MANY_REQUESTS", "Too many requests", 429);
    const reader = req.body?.getReader();
    if (!reader) return err("INVALID_REQUEST", "Request body required", 400);
    let raw = "";
    try {
      const decoder = new TextDecoder();
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1024) {
          await reader.cancel();
          return err("INVALID_REQUEST", "Request body too large", 400);
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return err("INVALID_REQUEST", "Invalid request body", 400);
    }
    const parsed = sponsorshipActionSchema.safeParse(body);
    if (!parsed.success)
      return err("INVALID_REQUEST", parsed.error.issues[0]?.message ?? "Invalid input", 400);
    return ok(await buildSponsorship(params.data.id, user.id, parsed.data));
  } catch (error) {
    return failure(error);
  }
}

export async function GET(req: NextRequest, ctx: Ctx): Promise<Response> {
  try {
    const user = await requireUser("ORGANIZER", false);
    const params = tournamentParamsSchema.safeParse(await ctx.params);
    const hash = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .safeParse(req.nextUrl.searchParams.get("hash"));
    if (!params.success || !hash.success)
      return err("INVALID_REQUEST", "Invalid tournament or transaction hash", 400);
    const limit = await rateLimit(`sponsorship-check:${user.id}`, { limit: 30, windowSec: 60 });
    if (!limit.ok) return err("TOO_MANY_REQUESTS", "Too many requests", 429);
    const tournament = await prisma.tournament.findUnique({ where: { id: params.data.id } });
    if (!tournament) return err("NOT_FOUND", "Tournament not found", 404);
    if (tournament.organizerId !== user.id)
      return err("FORBIDDEN", "Only the organizer can check sponsorship", 403);
    if (!tournament.contractId) return err("CONFLICT", "Tournament has not been deployed", 409);
    const sdk = await requireCurrentEscrow(tournament.contractId);
    return ok(await sdk.lookup(hash.data));
  } catch (error) {
    return failure(error);
  }
}
