import { createHash } from "node:crypto";
import { isValidEscrowPublicKey } from "@goodgameguild/escrow-sdk";
import { ok, err } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { probeBalance, probeRpc } from "@/server/services/testnet-readiness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public, read-only readiness probe for Join/Create guidance. It only reads
// RPC health and an account's native balance; it never builds, signs, funds
// or submits a transaction.
export async function GET(req: Request): Promise<Response> {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  try {
    const limit = await rateLimit(
      `readiness:ip:${createHash("sha256").update(ip).digest("hex")}`,
      RATE_LIMITS.readinessIp,
    );
    if (!limit.ok) return err("TOO_MANY_REQUESTS", "Too many checks. Try again shortly.", 429);
  } catch {
    // Rate-limit store outage must not hide RPC status; fall through.
  }

  const address = new URL(req.url).searchParams.get("address");
  if (address !== null && !isValidEscrowPublicKey(address)) {
    return err("INVALID_REQUEST", "Invalid Stellar wallet address", 400);
  }
  const [rpc, balance] = await Promise.all([
    probeRpc(),
    address ? probeBalance(address) : Promise.resolve(null),
  ]);
  return ok({ rpc, balance });
}
