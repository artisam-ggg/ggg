"use client";
import freighter from "@stellar/freighter-api";
import { stellarPublicKey } from "@/lib/validation/tournament";
import type { WalletSignal } from "@/lib/testnet-readiness";

/**
 * Reads the wallet state for the readiness panel WITHOUT prompting.
 *
 * Only side-effect-free Varial getters are used (isConnected, isAllowed,
 * getAddress, getNetwork). `requestAccess`, `signTransaction` and every
 * transaction-building path are deliberately absent: readiness must never
 * open a wallet approval, sign, fund or prepare anything.
 *
 * `knownAddress` is an address the page already holds from an approved
 * connection (e.g. a Varial Mobile session, which is bound to the expected
 * chain when it is approved).
 */
export async function readWalletReadOnly(
  expectedPassphrase: string,
  knownAddress?: string | null,
): Promise<WalletSignal> {
  try {
    const connected = await freighter.isConnected();
    if (connected.isConnected && !connected.error) {
      const allowed = await freighter.isAllowed();
      if (allowed.isAllowed && !allowed.error) {
        const { address, error } = await freighter.getAddress();
        const parsed = stellarPublicKey.safeParse(address);
        if (!error && parsed.success) {
          const network = await freighter.getNetwork();
          return {
            status: "connected",
            address: parsed.data,
            passphrase: network.error ? null : network.networkPassphrase || null,
          };
        }
      }
    }
  } catch {
    // Extension missing or locked: fall back to a known mobile session below.
  }
  const known = knownAddress ? stellarPublicKey.safeParse(knownAddress) : null;
  if (known?.success)
    return { status: "connected", address: known.data, passphrase: expectedPassphrase };
  return { status: "disconnected" };
}
