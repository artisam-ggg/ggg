import type { EventType, NoticeRecipientRole } from "../../generated/prisma/client";

/**
 * Lifecycle notice wording (Month 2 #443, #444). Pure: no database, env or network,
 * so the sender, its tests and the D3 sample generator share one rendering.
 */

export interface NoticeContent {
  subject: string;
  text: string;
}

export interface RenderInput {
  eventType: EventType;
  recipientRole: NoticeRecipientRole;
  /** FINALIZED only: whether this player is in a paid place. */
  isWinner?: boolean;
  tournament: { id: string; name: string; organizerPublicName: string | null };
  txHash: string | null;
  appUrl: string;
  network: string;
}

const lines = (...parts: (string | false | null | undefined)[]) =>
  parts.filter((part): part is string => typeof part === "string").join("\n");

/** Names are typed by organizers: a line break must not add a line or a header. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** Plain-text notice. Contains no wallet, email, contact or amount of another person. */
export function renderLifecycleNotice(input: RenderInput): NoticeContent {
  const { tournament, recipientRole } = input;
  const name = oneLine(tournament.name);
  const organizer = tournament.organizerPublicName
    ? oneLine(tournament.organizerPublicName)
    : "not provided";
  const page = `${input.appUrl.replace(/\/$/, "")}/tournaments/${tournament.id}`;
  const explorer = `https://stellar.expert/explorer/${input.network === "public" ? "public" : "testnet"}`;
  const receipt = input.txHash ? `Transaction receipt: ${explorer}/tx/${input.txHash}` : null;
  const player = recipientRole === "PLAYER";
  const bodies: Record<EventType, [string, string]> = {
    REGISTERED: player
      ? [
          `Registration confirmed: ${name}`,
          `Your entry to ${name} is confirmed on the network. You do not need to submit another transaction.`,
        ]
      : [
          `New confirmed registration: ${name}`,
          `A player's entry to ${name} was confirmed on the network. Your participant roster shows their details.`,
        ],
    FINALIZED: player
      ? [
          `Results confirmed: ${name}`,
          input.isWinner
            ? `The results of ${name} are confirmed on the network and you are listed as a winner. The escrow contract sent your payout to the wallet you joined with; the receipt is on the tournament page.`
            : `The results of ${name} are confirmed on the network. You are not in a paid place this time. The full results are on the tournament page.`,
        ]
      : [
          `Results confirmed: ${name}`,
          `The results of ${name} are confirmed on the network and payouts were made by the escrow contract.`,
        ],
    CANCELLED: player
      ? [
          `Tournament cancelled: ${name}`,
          `${name} was cancelled. If you paid an entry fee, claim your refund from the tournament page.`,
        ]
      : [
          `Tournament cancelled: ${name}`,
          `The cancellation of ${name} is confirmed on the network. Players with paid entries can claim refunds.`,
        ],
    REFUND_CLAIMED: [
      `Refund confirmed: ${name}`,
      `Your entry-fee refund for ${name} is confirmed on the network.`,
    ],
    PRIZE_FUNDED: [
      `Sponsorship confirmed: ${name}`,
      `A sponsorship contribution to the prize pool of ${name} is confirmed on the network.`,
    ],
    SPONSOR_REFUNDED: [
      `Sponsorship returned: ${name}`,
      `A sponsorship contribution to ${name} was returned to its sponsor on the network.`,
    ],
  };
  const [subject, summary] = bodies[input.eventType];
  const testnet = input.network === "testnet";
  return {
    subject: testnet ? `[Testnet] ${subject}` : subject,
    text: lines(
      summary,
      "",
      `Event: ${name}`,
      `Organizer: ${organizer}`,
      receipt,
      `Tournament page: ${page}`,
      "",
      testnet &&
        "This is a Stellar Testnet notice. Test tokens have no monetary value and this is not a production transaction.",
      `You received this because you are this tournament's ${player ? "participant" : "organizer"} on Good Game Guild.`,
    ),
  };
}

/** Inboxes that may be emailed. "all" means every verified recipient. */
export type NoticeAllowlist = Set<string> | "all";

/** Comma- or whitespace-separated list, normalized like notice recipients. `*` means all. */
export function parseNoticeAllowlist(value: string | undefined): NoticeAllowlist {
  const entries = (value ?? "")
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  return entries.includes("*") ? "all" : new Set(entries);
}
