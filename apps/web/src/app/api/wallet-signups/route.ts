import { ok, err } from "@/lib/api";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { walletSignupSchema } from "@/lib/validation/wallet-signup";
import { recordWalletSignup } from "@/server/services/wallet-signups";

export async function POST(req: Request): Promise<Response> {
  const response = await handle(req);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

async function handle(req: Request): Promise<Response> {
  try {
    assertSameOrigin(req);
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    const limit = await rateLimit(`wallet-signup:${ip}`, { limit: 30, windowSec: 60 });
    if (!limit.ok) return err("TOO_MANY_REQUESTS", "Please try again later.", 429);
    const reader = req.body?.getReader();
    if (!reader) return err("INVALID_REQUEST", "Invalid wallet connection.", 400);
    const decoder = new TextDecoder();
    let text = "";
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) {
        await reader.cancel();
        return err("INVALID_REQUEST", "Invalid wallet connection.", 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return err("INVALID_REQUEST", "Invalid wallet connection.", 400);
    }
    const parsed = walletSignupSchema.safeParse(raw);
    if (!parsed.success) return err("INVALID_REQUEST", "Invalid wallet connection.", 400);
    return ok(await recordWalletSignup(parsed.data));
  } catch (error) {
    if (error instanceof CsrfError)
      return err("CSRF_VIOLATION", "Cross-origin request rejected", 403);
    return err("UNAVAILABLE", "Wallet registration is temporarily unavailable.", 503);
  }
}
