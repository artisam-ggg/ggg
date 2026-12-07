import { z } from "zod";
import { stellarPublicKey } from "@/lib/validation/tournament";

export const walletSignupSchema = z
  .object({
    walletAddress: stellarPublicKey,
    role: z.enum(["PLAYER", "ORGANIZER", "REFEREE", "UNKNOWN"]).default("UNKNOWN"),
    network: z.enum(["testnet", "public"]),
  })
  .strict();
export type WalletSignupInput = z.infer<typeof walletSignupSchema>;
