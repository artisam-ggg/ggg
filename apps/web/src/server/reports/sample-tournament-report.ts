import type { TournamentReport } from "@/server/services/tournament-report";

/**
 * Synthetic, Testnet-shaped tournament reports (#443, #446, #447). Used by
 * the report tests and by `scripts/generate-report-samples.ts` for the D4
 * sample PDF/.xlsx files. Every name, email, phone number, wallet and hash
 * here is made up; none belongs to a real person or a real Testnet
 * transaction.
 *
 * The amounts are chosen to catch float rounding: a 1-stroop sponsorship
 * makes the pool 40.0000001 XLM, and the 60/30/10 split pays the 1-stroop
 * dust to rank 1, as the contract does.
 */
const wallet = (letter: string) => `G${letter.repeat(55)}`;
/** 64-character hashes, some all digits or with leading zeros, which a spreadsheet would mangle as numbers. */
const hash = (seed: string) => seed.repeat(64).slice(0, 64);
const xlm = (stroops: bigint) =>
  `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, "0")} XLM`;
const exact = (stroops: bigint) => ({ stroops: stroops.toString(), display: xlm(stroops) });

const CONTRACT = `C${"S".repeat(55)}`;
const TOKEN = `C${"T".repeat(55)}`;
const ORGANIZER = wallet("O");
const REFEREE = wallet("R");

// ── Populated: a finished tournament with funding, results and payouts ──
const ENTRY = 50_000_000n; // 5 XLM
const COLLECTED = ENTRY * 4n; // 20 XLM
const FUNDED = 200_000_001n; // 20.0000001 XLM
const POOL = COLLECTED + FUNDED; // 40.0000001 XLM before settlement
const PAID = [240_000_001n, 120_000_000n, 40_000_000n]; // 60/30/10, dust to rank 1
const PAID_TOTAL = PAID.reduce((a, b) => a + b, 0n);

const players = [
  [
    "Player One",
    "A",
    "player.one.sample@gmail.com",
    "+10000000001",
    "1",
    "2026-12-17T10:02:11.000Z",
  ],
  [
    "Zoë 李",
    "B",
    "player.two.sample@gmail.com",
    "+44 (20) 0000-0002",
    "2",
    "2026-12-17T10:15:40.000Z",
  ],
  [
    '=HYPERLINK("https://example.com","not a link")',
    "C",
    "player.three.sample@gmail.com",
    "+10000000003",
    "0012",
    "2026-12-17T11:30:05.000Z",
  ],
  [
    "+cmd|' /C calc'!A0",
    "D",
    "@player.four.sample@gmail.com",
    "-10000000004",
    "9",
    "2026-12-17T12:00:00.000Z",
  ],
] as const;

export const SAMPLE_TOURNAMENT_REPORT: TournamentReport = {
  generatedAt: "2026-12-23T09:00:00.000Z",
  network: "testnet",
  tournament: {
    id: "cmsample0000000000000d3rpt",
    name: "Friday Night Fights (sample)",
    gameTitle: "Street Fighter 6",
    organizerPublicName: "Sample Esports",
    visibility: "LISTED",
    status: "FINISHED",
    asset: "XLM",
    entryFee: xlm(ENTRY),
    prizePool: xlm(POOL - PAID_TOTAL),
    totalCollected: xlm(COLLECTED),
    totalPaidOut: xlm(PAID_TOTAL),
    totalRefunded: xlm(0n),
    sponsorshipFunded: xlm(FUNDED),
    settlementDeadline: "2026-12-19T12:00:00.000Z",
    maxParticipants: 16,
    participantCount: players.length,
    contractId: CONTRACT,
    deployTxHash: hash("0"),
    createdAt: "2026-12-16T08:00:00.000Z",
    finalizedAt: "2026-12-18T20:00:00.000Z",
    cancelledAt: null,
  },
  escrow: {
    deployment: "Deployed (confirmed)",
    contractId: CONTRACT,
    tokenAddress: TOKEN,
    organizerAddress: ORGANIZER,
    refereeAddress: REFEREE,
    payoutSplit: "#1 60% / #2 30% / #3 10%",
    settlementDeadline: "2026-12-19T12:00:00.000Z",
    deployTxHash: hash("0"),
    initializeTxHash: null,
  },
  totals: {
    entryFee: exact(ENTRY),
    entryFeesCollected: exact(COLLECTED),
    sponsorshipFunded: exact(FUNDED),
    sponsorshipReturned: exact(0n),
    paidOut: exact(PAID_TOTAL),
    refunded: exact(0n),
    prizePool: exact(POOL - PAID_TOTAL),
  },
  pending: { joins: 1, deployTxHash: null },
  participants: players.map(([name, letter, email, contactNumber, seed, joinedAt], index) => ({
    joinedAt,
    name,
    playerAddr: wallet(letter),
    email,
    // The fourth player joined before verification proofs were recorded (#444).
    emailVerifiedAt: index === 3 ? null : joinedAt,
    contactNumber,
    joinTxHash: hash(seed),
  })),
  results: PAID.map((amount, index) => ({
    rank: index + 1,
    name: players[index]![0],
    playerAddr: wallet(players[index]![1]),
    share: ["60%", "30%", "10%"][index]!,
    amount: xlm(amount),
  })),
  payouts: PAID.map((amount, index) => ({
    rank: index + 1,
    playerAddr: wallet(players[index]![1]),
    amount: xlm(amount),
    txHash: hash("f"),
  })),
  funding: [
    {
      recordedAt: "2026-12-17T10:40:00.000Z",
      type: "Sponsorship funded",
      sponsorAddr: ORGANIZER,
      amount: xlm(200_000_000n),
      ledger: 1200555,
      txHash: hash("4"),
    },
    {
      recordedAt: "2026-12-17T10:45:00.000Z",
      type: "Sponsorship funded",
      sponsorAddr: ORGANIZER,
      amount: xlm(1n),
      ledger: 1200610,
      txHash: hash("5"),
    },
  ],
  refunds: [],
  events: [
    ...players.map(([, letter, , , seed, joinedAt], index) => ({
      createdAt: joinedAt.replace(/\d\d\.000Z$/, "59.000Z"),
      type: "REGISTERED",
      ledger: 1200101 + index * 150,
      txHash: hash(seed),
      details: `player: ${wallet(letter)} | poolAfter: ${(ENTRY * BigInt(index + 1)).toString()}`,
    })),
    {
      createdAt: "2026-12-17T10:40:00.000Z",
      type: "PRIZE_FUNDED",
      ledger: 1200555,
      txHash: hash("4"),
      details: `organizer: ${ORGANIZER} | amount: 200000000`,
    },
    {
      createdAt: "2026-12-17T10:45:00.000Z",
      type: "PRIZE_FUNDED",
      ledger: 1200610,
      txHash: hash("5"),
      details: `organizer: ${ORGANIZER} | amount: 1`,
    },
    {
      createdAt: "2026-12-18T20:00:00.000Z",
      type: "FINALIZED",
      ledger: 1215000,
      txHash: hash("f"),
      details: `winners: ${[0, 1, 2].map((i) => wallet(players[i]![1])).join(", ")} | amounts: ${PAID.join(", ")}`,
    },
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  transactions: [],
  notices: [
    {
      createdAt: "2026-12-17T10:02:20.000Z",
      eventType: "REGISTERED",
      recipientRole: "PLAYER",
      recipient: "player.one.sample@gmail.com",
      status: "SENT",
    },
    {
      createdAt: "2026-12-18T20:00:05.000Z",
      eventType: "FINALIZED",
      recipientRole: "ORGANIZER",
      recipient: "host.sample@gmail.com",
      status: "PENDING",
    },
  ],
};
SAMPLE_TOURNAMENT_REPORT.transactions = [
  { kind: "Escrow deployment", txHash: hash("0"), ledger: null, recordedAt: null },
  ...SAMPLE_TOURNAMENT_REPORT.events.map((e) => ({
    kind:
      e.type === "REGISTERED"
        ? "Join"
        : e.type === "PRIZE_FUNDED"
          ? "Sponsorship funding"
          : "Finalize and payout",
    txHash: e.txHash!,
    ledger: e.ledger,
    recordedAt: e.createdAt,
  })),
];

// ── Cancelled: refunds claimed and sponsorship returned ──
const C_ENTRY = 25_000_000n; // 2.5 XLM
const C_COLLECTED = C_ENTRY * 3n;
const C_FUNDED = 10_000_000n;
const C_REFUNDED = C_ENTRY * 2n;

export const SAMPLE_CANCELLED_TOURNAMENT_REPORT: TournamentReport = {
  ...SAMPLE_TOURNAMENT_REPORT,
  tournament: {
    ...SAMPLE_TOURNAMENT_REPORT.tournament,
    id: "cmsample0000000000000d4cxl",
    name: "Weekend Cup (sample, cancelled)",
    status: "CANCELLED",
    entryFee: xlm(C_ENTRY),
    prizePool: xlm(C_COLLECTED + C_FUNDED - C_REFUNDED - C_FUNDED),
    totalCollected: xlm(C_COLLECTED),
    totalPaidOut: xlm(0n),
    totalRefunded: xlm(C_REFUNDED),
    sponsorshipFunded: xlm(C_FUNDED),
    participantCount: 3,
    finalizedAt: null,
    cancelledAt: "2026-12-18T15:00:00.000Z",
  },
  escrow: { ...SAMPLE_TOURNAMENT_REPORT.escrow, payoutSplit: "#1 100%" },
  totals: {
    entryFee: exact(C_ENTRY),
    entryFeesCollected: exact(C_COLLECTED),
    sponsorshipFunded: exact(C_FUNDED),
    sponsorshipReturned: exact(C_FUNDED),
    paidOut: exact(0n),
    refunded: exact(C_REFUNDED),
    prizePool: exact(C_COLLECTED + C_FUNDED - C_REFUNDED - C_FUNDED),
  },
  pending: { joins: 0, deployTxHash: null },
  participants: SAMPLE_TOURNAMENT_REPORT.participants.slice(0, 3),
  results: [],
  payouts: [],
  funding: [
    {
      recordedAt: "2026-12-17T10:40:00.000Z",
      type: "Sponsorship funded",
      sponsorAddr: ORGANIZER,
      amount: xlm(C_FUNDED),
      ledger: 1200555,
      txHash: hash("4"),
    },
    {
      recordedAt: "2026-12-18T15:10:00.000Z",
      type: "Sponsorship returned",
      sponsorAddr: ORGANIZER,
      amount: xlm(C_FUNDED),
      ledger: 1214100,
      txHash: hash("6"),
    },
  ],
  refunds: [0, 1].map((index) => ({
    recordedAt: `2026-12-18T16:0${index}:00.000Z`,
    name: players[index]![0],
    playerAddr: wallet(players[index]![1]),
    amount: xlm(C_ENTRY),
    ledger: 1214200 + index,
    txHash: hash(index ? "8" : "7"),
  })),
  events: [],
  transactions: [
    { kind: "Escrow deployment", txHash: hash("0"), ledger: null, recordedAt: null },
    { kind: "Cancel", txHash: hash("c"), ledger: 1214000, recordedAt: "2026-12-18T15:00:00.000Z" },
    {
      kind: "Sponsorship return",
      txHash: hash("6"),
      ledger: 1214100,
      recordedAt: "2026-12-18T15:10:00.000Z",
    },
    {
      kind: "Refund claim",
      txHash: hash("7"),
      ledger: 1214200,
      recordedAt: "2026-12-18T16:00:00.000Z",
    },
    {
      kind: "Refund claim",
      txHash: hash("8"),
      ledger: 1214201,
      recordedAt: "2026-12-18T16:01:00.000Z",
    },
  ],
  notices: [],
};

SAMPLE_CANCELLED_TOURNAMENT_REPORT.events = [
  {
    createdAt: "2026-12-18T15:00:00.000Z",
    type: "CANCELLED",
    ledger: 1214000,
    txHash: hash("c"),
    details: "claimableCount: 3",
  },
  {
    createdAt: "2026-12-18T15:10:00.000Z",
    type: "SPONSOR_REFUNDED",
    ledger: 1214100,
    txHash: hash("6"),
    details: `organizer: ${ORGANIZER} | amount: ${C_FUNDED}`,
  },
  ...SAMPLE_CANCELLED_TOURNAMENT_REPORT.refunds.map((r) => ({
    createdAt: r.recordedAt,
    type: "REFUND_CLAIMED",
    ledger: r.ledger,
    txHash: r.txHash,
    details: `player: ${r.playerAddr} | amount: ${C_ENTRY}`,
  })),
];

// ── Empty: deployed, no confirmed records, one join still pending ──
export const SAMPLE_EMPTY_TOURNAMENT_REPORT: TournamentReport = {
  ...SAMPLE_TOURNAMENT_REPORT,
  tournament: {
    ...SAMPLE_TOURNAMENT_REPORT.tournament,
    id: "cmsample0000000000000d4mty",
    name: "New Year Open (sample, no entries yet)",
    status: "ACTIVE",
    prizePool: xlm(0n),
    totalCollected: xlm(0n),
    totalPaidOut: xlm(0n),
    totalRefunded: xlm(0n),
    sponsorshipFunded: xlm(0n),
    participantCount: 0,
    settlementDeadline: "2027-01-02T12:00:00.000Z",
    finalizedAt: null,
  },
  escrow: {
    ...SAMPLE_TOURNAMENT_REPORT.escrow,
    payoutSplit: "#1 100%",
    settlementDeadline: "2027-01-02T12:00:00.000Z",
  },
  totals: {
    entryFee: exact(ENTRY),
    entryFeesCollected: exact(0n),
    sponsorshipFunded: exact(0n),
    sponsorshipReturned: exact(0n),
    paidOut: exact(0n),
    refunded: exact(0n),
    prizePool: exact(0n),
  },
  pending: { joins: 1, deployTxHash: null },
  participants: [],
  results: [],
  payouts: [],
  funding: [],
  refunds: [],
  events: [],
  transactions: [{ kind: "Escrow deployment", txHash: hash("0"), ledger: null, recordedAt: null }],
  notices: [],
};
