"use client";

import {
  captureWalletSignedUp,
  type WalletRole,
  type WalletAnalyticsContext,
} from "@/lib/analytics";
import { z } from "zod";

const signupResponseSchema = z.object({
  ok: z.literal(true),
  data: z.object({ created: z.boolean() }),
});

export async function trackWalletSignup(
  walletAddress: string,
  role: WalletRole,
  context: WalletAnalyticsContext,
): Promise<void> {
  try {
    const network =
      context.network === "Stellar Testnet"
        ? "testnet"
        : context.network === "Stellar Public Network"
          ? "public"
          : context.network;
    if (network !== "testnet" && network !== "public") return;
    const response = await fetch("/api/wallet-signups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ walletAddress, role, network }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return;
    const body = signupResponseSchema.safeParse(await response.json());
    if (body.success && body.data.data.created) captureWalletSignedUp(walletAddress, role, context);
  } catch {
    // Wallet registration must never prevent connecting, signing, or playing.
  }
}
