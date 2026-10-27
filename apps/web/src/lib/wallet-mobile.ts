"use client";

import type SignClient from "@walletconnect/sign-client";
import { z } from "zod";
import { stellarPublicKey } from "@/lib/validation/tournament";
import { stellarNetworkLabel } from "@/lib/stellar-network";
import { freighterDeepLink, openFreighter } from "@/lib/freighter-link";

type Session = ReturnType<SignClient["session"]["get"]>;
export type MobileWalletPrompt = {
  kind: "connect" | "sign";
  href: string;
  cancel: () => void;
};

const listeners = new Set<() => void>();
const invalidationListeners = new Set<() => void>();
let prompt: MobileWalletPrompt | null = null;
let clientPromise: Promise<SignClient> | undefined;
let sessionTopic: string | undefined;
let connecting: { chain: string; promise: Promise<string> } | undefined;
const WAIT_MS = 120_000;

export const getMobileWalletPrompt = () => prompt;
export const getServerMobileWalletPrompt = () => null;
export function subscribeMobileWalletPrompt(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function subscribeMobileWalletInvalidation(listener: () => void) {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
}
function setPrompt(value: MobileWalletPrompt | null) {
  prompt = value;
  listeners.forEach((listener) => listener());
}
function invalidate() {
  prompt?.cancel();
  invalidationListeners.forEach((listener) => listener());
}

function chainFor(passphrase: string) {
  if (passphrase === "Test SDF Network ; September 2015") return "stellar:testnet";
  if (passphrase === "Public Global Stellar Network ; September 2015") return "stellar:pubnet";
  throw new Error("Freighter Mobile supports Stellar Testnet and the Stellar Public Network.");
}

// Protocol keys and approved accounts live only in this tab's memory. A reload
// requires a fresh connection; no cached address is used as an authorization claim.
function memoryStorage() {
  const values = new Map<string, unknown>();
  return {
    async getKeys() {
      return [...values.keys()];
    },
    async getEntries<T>() {
      return [...values.entries()] as [string, T][];
    },
    async getItem<T>(key: string) {
      return values.get(key) as T | undefined;
    },
    async setItem<T>(key: string, value: T) {
      values.set(key, value);
    },
    async removeItem(key: string) {
      values.delete(key);
    },
  };
}

async function getClient(): Promise<SignClient> {
  const projectId = z
    .string()
    .regex(/^[a-f0-9]{32}$/i)
    .safeParse(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID);
  if (!projectId.success) {
    throw new Error("Mobile wallet connection is not configured. Please contact support.");
  }
  clientPromise ??= (async () => {
    const { default: Client } = await import("@walletconnect/sign-client");
    const client = await Client.init({
      projectId: projectId.data,
      relayUrl: "wss://relay.walletconnect.com",
      storage: memoryStorage(),
      telemetryEnabled: false,
      metadata: {
        name: "Good Game Guild",
        description: "Tournament prize escrow on Stellar",
        url: window.location.origin,
        icons: [`${window.location.origin}/ggg-cover.png`],
      },
    });
    const remove = ({ topic }: { topic: string }) => {
      if (topic !== sessionTopic) return;
      sessionTopic = undefined;
      invalidate();
    };
    client.on("session_delete", remove);
    client.on("session_expire", remove);
    client.on("session_update", ({ topic }) => {
      if (topic === sessionTopic) invalidate();
    });
    client.on("session_event", ({ topic, params }) => {
      if (
        topic === sessionTopic &&
        ["accountsChanged", "chainChanged"].includes(params.event.name)
      ) {
        invalidate();
      }
    });
    return client;
  })().catch(() => {
    clientPromise = undefined;
    throw new Error("Could not reach Freighter Mobile. Check your connection, then try again.");
  });
  return clientPromise;
}

const sessionSchema = z.object({
  expiry: z.number(),
  namespaces: z.object({
    stellar: z.object({ accounts: z.array(z.string()), methods: z.array(z.string()) }),
  }),
});

function addressFrom(session: Session, chain: string, passphrase: string): string {
  const parsed = sessionSchema.safeParse(session);
  if (!parsed.success || parsed.data.expiry <= Date.now() / 1000) {
    throw new Error("Your mobile wallet session has expired. Connect Freighter again.");
  }
  const namespace = parsed.data.namespaces.stellar;
  if (!namespace.methods.includes("stellar_signXDR")) {
    throw new Error("Freighter did not approve transaction signing. Disconnect and connect again.");
  }
  const account = namespace.accounts.find((account) => account.startsWith(`${chain}:`));
  if (!account) {
    throw new Error(
      `Wrong network. Switch Freighter to ${stellarNetworkLabel(passphrase)}, then connect again.`,
    );
  }
  const address = stellarPublicKey.safeParse(account.slice(chain.length + 1));
  if (!address.success) throw new Error("Freighter returned an invalid Stellar address.");
  return address.data;
}

async function waitForWallet<T>(
  operation: Promise<T>,
  kind: MobileWalletPrompt["kind"],
  href: string,
  autoOpen = true,
): Promise<T> {
  if (prompt) throw new Error("A Freighter request is already waiting for approval.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancelled = new Promise<never>((_, reject) => {
    const cancel = () =>
      reject(
        new Error(
          kind === "sign"
            ? "Signing cancelled. Nothing was submitted."
            : "Wallet connection cancelled. Try again when ready.",
        ),
      );
    setPrompt({ kind, href, cancel });
    timer = setTimeout(
      () => reject(new Error("Freighter did not respond. Open the wallet and try again.")),
      WAIT_MS,
    );
  });
  try {
    // Some mobile browsers block an app switch after asynchronous work. The
    // prompt keeps the same link available for an explicit user tap.
    try {
      if (autoOpen) openFreighter(href);
    } catch {
      /* The explicit link remains available. */
    }
    return await Promise.race([operation, cancelled]);
  } finally {
    clearTimeout(timer);
    setPrompt(null);
  }
}

async function connect(client: SignClient, chain: string, passphrase: string): Promise<string> {
  if (prompt) throw new Error("A Freighter request is already waiting for approval.");
  const { uri, approval } = await client.connect({
    requiredNamespaces: {
      stellar: { chains: [chain], methods: ["stellar_signXDR"], events: ["accountsChanged"] },
    },
  });
  let abandoned = false;
  let approvedSession: Session | undefined;
  const approved = approval();
  // A user may approve in the app after cancelling or timing out in the browser.
  // Close that late session instead of silently reconnecting the UI.
  void approved.then(
    (session) => {
      approvedSession = session;
      if (abandoned)
        void client
          .disconnect({
            topic: session.topic,
            reason: { code: 6000, message: "Connection cancelled" },
          })
          .catch(() => {});
    },
    () => {},
  );
  try {
    if (!uri) throw new Error("Could not open Freighter. Please try connecting again.");
    const session = await waitForWallet(approved, "connect", freighterDeepLink(uri));
    const address = addressFrom(session, chain, passphrase);
    sessionTopic = session.topic;
    return address;
  } catch (error) {
    abandoned = true;
    // Also close an already-approved but invalid session.
    if (approvedSession)
      void client
        .disconnect({
          topic: approvedSession.topic,
          reason: { code: 6000, message: "Connection cancelled" },
        })
        .catch(() => {});
    if (uri)
      void client.core.pairing.disconnect({ topic: uri.slice(3).split("@")[0]! }).catch(() => {});
    throw error instanceof Error
      ? error
      : new Error("Wallet connection was not approved. Open Freighter and try again.");
  }
}

export async function ensureMobileWallet(passphrase: string): Promise<string> {
  const chain = chainFor(passphrase);
  const client = await getClient();
  if (sessionTopic) {
    try {
      return addressFrom(client.session.get(sessionTopic), chain, passphrase);
    } catch (error) {
      await disconnectMobileWallet();
      throw error;
    }
  }
  if (connecting) {
    if (connecting.chain !== chain)
      throw new Error("Finish the current Freighter connection before switching networks.");
    return connecting.promise;
  }
  const promise = connect(client, chain, passphrase);
  connecting = { chain, promise };
  try {
    return await promise;
  } finally {
    connecting = undefined;
  }
}

export async function signMobileTransaction(
  xdr: string,
  passphrase: string,
  address: string,
): Promise<string> {
  const client = await getClient();
  const topic = sessionTopic;
  const chain = chainFor(passphrase);
  if (!topic || addressFrom(client.session.get(topic), chain, passphrase) !== address) {
    throw new Error("Your wallet account changed. Connect Freighter again before signing.");
  }
  // Publish the request before switching apps: Safari may suspend this tab
  // as soon as Freighter opens, preventing an unsent request from arriving.
  const openWhenSent = ({ topic: sentTopic }: { topic: string }) => {
    if (sentTopic !== topic || prompt?.kind !== "sign") return;
    try {
      openFreighter(freighterDeepLink());
    } catch {
      /* The explicit link remains available. */
    }
  };
  try {
    if (prompt) throw new Error("A Freighter request is already waiting for approval.");
    client.on("session_request_sent", openWhenSent);
    const request = client.request<unknown>({
      topic,
      chainId: chain,
      request: { method: "stellar_signXDR", params: { xdr } },
    });
    const result = await waitForWallet(request, "sign", freighterDeepLink(), false);
    if (
      sessionTopic !== topic ||
      addressFrom(client.session.get(topic), chain, passphrase) !== address
    ) {
      throw new Error("Your wallet account changed. Connect Freighter again before signing.");
    }
    const parsed = z.object({ signedXDR: z.string().trim().min(1) }).safeParse(result);
    if (!parsed.success)
      throw new Error("Freighter returned an invalid signed transaction. Nothing was submitted.");
    return parsed.data.signedXDR;
  } catch (error) {
    throw error instanceof Error
      ? error
      : new Error(
          "Transaction signature was not approved. Review the request in Freighter, then try again. Nothing was submitted.",
        );
  } finally {
    client.off("session_request_sent", openWhenSent);
  }
}

export async function disconnectMobileWallet(): Promise<void> {
  const topic = sessionTopic;
  sessionTopic = undefined;
  if (topic || prompt) invalidate();
  if (!topic || !clientPromise) return;
  const client = await clientPromise;
  // Local authorization is cleared even if the relay cannot be reached.
  await client
    .disconnect({ topic, reason: { code: 6000, message: "User disconnected" } })
    .catch(() => {});
}
