import "server-only";
import type { TournamentReport } from "@/server/services/tournament-report";
import { createRecordsPdf, createTableWorkbook, type ReportValue } from "./report-kit";

/** Owner-only tournament report files (Month 2 #443), built on the shared report kit. */

const TESTNET_NOTE =
  "Stellar Testnet data. Test tokens have no monetary value; nothing here is production traction.";

function overview(report: TournamentReport): [string, ReportValue][] {
  const t = report.tournament;
  return [
    ["Generated (UTC)", report.generatedAt],
    ["Network", report.network === "testnet" ? "Stellar Testnet" : report.network],
    ["Tournament", t.name],
    ["Tournament ID", t.id],
    ["Game", t.gameTitle],
    ["Organizer public name", t.organizerPublicName ?? "Not set"],
    ["Visibility", t.visibility],
    ["Status", t.status],
    ["Entry fee", t.entryFee],
    ["Prize pool (confirmed)", t.prizePool],
    ["Entry fees collected", t.totalCollected],
    ["Sponsorship funded", t.sponsorshipFunded],
    ["Paid out", t.totalPaidOut],
    ["Refunded", t.totalRefunded],
    ["Settlement deadline (UTC)", t.settlementDeadline ?? "Not set"],
    [
      "Confirmed participants",
      t.maxParticipants == null
        ? String(t.participantCount)
        : `${t.participantCount} / ${t.maxParticipants}`,
    ],
    ["Escrow contract", t.contractId ?? "Not deployed"],
    ["Deploy transaction", t.deployTxHash ?? "--"],
  ];
}

const participantColumns = [
  ["Joined (UTC)", 26],
  ["Player name", 26],
  ["Wallet address", 60],
  ["Email", 32],
  ["Contact", 20],
  ["Join tx_hash", 68],
] as const;
const eventColumns = [
  ["Recorded (UTC)", 26],
  ["Event", 20],
  ["Ledger", 12],
  ["tx_hash", 68],
  ["Details", 90],
] as const;
const payoutColumns = [
  ["Rank", 8],
  ["Wallet address", 60],
  ["Amount", 24],
  ["tx_hash", 68],
] as const;
const noticeColumns = [
  ["Queued (UTC)", 26],
  ["Event", 20],
  ["Recipient role", 16],
  ["Recipient", 34],
  ["Status", 12],
] as const;

const rows = {
  participants: (r: TournamentReport) =>
    r.participants.map((p) => [
      p.joinedAt,
      p.name,
      p.playerAddr,
      p.email,
      p.contactNumber,
      p.joinTxHash,
    ]),
  events: (r: TournamentReport) =>
    r.events.map((e) => [e.createdAt, e.type, e.ledger, e.txHash, e.details]),
  payouts: (r: TournamentReport) =>
    r.payouts.map((p) => [p.rank, p.playerAddr, p.amount, p.txHash]),
  notices: (r: TournamentReport) =>
    r.notices.map((n) => [n.createdAt, n.eventType, n.recipientRole, n.recipient, n.status]),
};

export async function createTournamentReportXlsx(report: TournamentReport): Promise<Uint8Array> {
  return createTableWorkbook({
    title: "GGG tournament report",
    tables: [
      {
        sheet: "Participants",
        columns: participantColumns,
        rows: rows.participants(report),
        emptyText: "No confirmed participants yet.",
      },
      {
        sheet: "Ledger events",
        columns: eventColumns,
        rows: rows.events(report),
        emptyText: "No confirmed contract events yet.",
      },
      {
        sheet: "Payouts",
        columns: payoutColumns,
        rows: rows.payouts(report),
        emptyText: "No payouts yet.",
      },
      {
        sheet: "Notices",
        columns: noticeColumns,
        rows: rows.notices(report),
        emptyText: "No lifecycle notices queued yet.",
      },
    ],
    summary: [
      ...overview(report),
      ["Scope", "Confirmed records only. Pending joins and unconfirmed transactions are excluded."],
      ["Data", TESTNET_NOTE],
    ],
  });
}

function records(columns: readonly (readonly [string, number])[], data: ReportValue[][]) {
  return data.map((row, index) => ({
    heading: `#${index + 1} / ${String(row[1] ?? "")}`,
    fields: columns.map(([label], column) => [label, row[column]] as [string, ReportValue]),
  }));
}

export async function createTournamentReportPdf(report: TournamentReport): Promise<Uint8Array> {
  return createRecordsPdf({
    title: "GGG tournament report",
    runningHeader: `GGG / Tournament report / ${report.tournament.name}`,
    generatedAt: report.generatedAt,
    headerLines: [
      ...overview(report).map(([label, value]) => `${label}: ${value ?? "--"}`),
      "Confirmed records only. Pending joins and unconfirmed transactions are excluded.",
      TESTNET_NOTE,
    ],
    sections: [
      {
        title: `Participants (${report.participants.length})`,
        records: records(participantColumns, rows.participants(report)),
        emptyText: "No confirmed participants yet.",
      },
      {
        title: `Ledger events (${report.events.length})`,
        records: records(eventColumns, rows.events(report)),
        emptyText: "No confirmed contract events yet.",
      },
      {
        title: `Payouts (${report.payouts.length})`,
        records: records(payoutColumns, rows.payouts(report)),
        emptyText: "No payouts yet.",
      },
      {
        title: `Lifecycle notices (${report.notices.length})`,
        records: records(noticeColumns, rows.notices(report)),
        emptyText: "No lifecycle notices queued yet.",
      },
    ],
    attachment: {
      data: report,
      description: "Complete original tournament report data, including Unicode text.",
    },
  });
}
