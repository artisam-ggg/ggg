import type { TournamentReport } from "@/server/services/tournament-report";

/**
 * Synthetic, Testnet-shaped tournament report (Month 2 #443). Used by the
 * report tests and by `scripts/generate-report-samples.ts` to produce the
 * D3 sample PDF/.xlsx. Every name, email, phone number, wallet and hash here
 * is made up; none belongs to a real person or a real Testnet transaction.
 */
const wallet = (letter: string) => `G${letter.repeat(55)}`;
const hash = (digit: string) => digit.repeat(64);

export const SAMPLE_TOURNAMENT_REPORT: TournamentReport = {
  generatedAt: "2026-12-18T09:00:00.000Z",
  network: "testnet",
  tournament: {
    id: "cmsample0000000000000d3rpt",
    name: "Friday Night Fights (sample)",
    gameTitle: "Street Fighter 6",
    organizerPublicName: "Sample Esports",
    visibility: "LISTED",
    status: "ACTIVE",
    asset: "XLM",
    entryFee: "5.0000000 XLM",
    prizePool: "35.0000000 XLM",
    totalCollected: "15.0000000 XLM",
    totalPaidOut: "0.0000000 XLM",
    totalRefunded: "0.0000000 XLM",
    sponsorshipFunded: "20.0000000 XLM",
    settlementDeadline: "2026-12-19T12:00:00.000Z",
    maxParticipants: 16,
    participantCount: 3,
    contractId: `C${"S".repeat(55)}`,
    deployTxHash: hash("0"),
  },
  participants: [
    {
      joinedAt: "2026-12-17T10:02:11.000Z",
      name: "Player One",
      playerAddr: wallet("A"),
      email: "player.one.sample@gmail.com",
      contactNumber: "+10000000001",
      joinTxHash: hash("1"),
    },
    {
      joinedAt: "2026-12-17T10:15:40.000Z",
      name: "Zoë 李",
      playerAddr: wallet("B"),
      email: "player.two.sample@gmail.com",
      contactNumber: "+10000000002",
      joinTxHash: hash("2"),
    },
    {
      joinedAt: "2026-12-17T11:30:05.000Z",
      name: '=HYPERLINK("https://example.com","not a link")',
      playerAddr: wallet("C"),
      email: "player.three.sample@gmail.com",
      contactNumber: "+10000000003",
      joinTxHash: hash("3"),
    },
  ],
  events: [
    {
      createdAt: "2026-12-17T10:02:20.000Z",
      type: "REGISTERED",
      ledger: 1200101,
      txHash: hash("1"),
      details: `player: ${wallet("A")}`,
    },
    {
      createdAt: "2026-12-17T10:15:49.000Z",
      type: "REGISTERED",
      ledger: 1200260,
      txHash: hash("2"),
      details: `player: ${wallet("B")}`,
    },
    {
      createdAt: "2026-12-17T10:40:00.000Z",
      type: "PRIZE_FUNDED",
      ledger: 1200555,
      txHash: hash("4"),
      details: `sponsor: ${wallet("D")} | amount: 200000000`,
    },
    {
      createdAt: "2026-12-17T11:30:14.000Z",
      type: "REGISTERED",
      ledger: 1201403,
      txHash: hash("3"),
      details: `player: ${wallet("C")}`,
    },
  ],
  payouts: [],
  notices: [
    {
      createdAt: "2026-12-17T10:02:20.000Z",
      eventType: "REGISTERED",
      recipientRole: "ORGANIZER",
      recipient: "host.sample@gmail.com",
      status: "PENDING",
    },
    {
      createdAt: "2026-12-17T10:02:20.000Z",
      eventType: "REGISTERED",
      recipientRole: "PLAYER",
      recipient: "player.one.sample@gmail.com",
      status: "SENT",
    },
    {
      createdAt: "2026-12-17T10:40:00.000Z",
      eventType: "PRIZE_FUNDED",
      recipientRole: "ORGANIZER",
      recipient: "host.sample@gmail.com",
      status: "PENDING",
    },
  ],
};
