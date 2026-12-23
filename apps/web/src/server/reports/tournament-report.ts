import "server-only";
import type { TournamentReport } from "@/server/services/tournament-report";
import { PENDING_LABEL } from "./report-labels";
import {
  createRecordsPdf,
  createTableWorkbook,
  type ReportTable,
  type ReportValue,
} from "./report-kit";

/**
 * Owner-only tournament report files (#443, #446, #447), built on the shared
 * report kit. The PDF and the .xlsx are rendered from the same report object
 * and the same `reportFacts`, so their snapshot time, record counts and
 * confirmed totals are identical by construction (and checked in tests).
 */

export const TESTNET_NOTE =
  "Stellar Testnet data. Test tokens have no monetary value; nothing here is production traction.";
export const SCOPE_NOTE =
  "Confirmed records only. Joins awaiting their ledger event are counted as pending and excluded from participants and totals.";
export const EMPTY_NOTE =
  "No confirmed participants, funding, results, payouts or refunds yet. Every total is 0.";

const exact = (amount: { stroops: string; display: string }) =>
  `${amount.display} (${amount.stroops} stroops)`;

/**
 * The facts both formats must agree on: snapshot time, record counts and
 * exact confirmed totals. Rendered verbatim in the PDF header and the .xlsx
 * Summary sheet.
 */
export function reportFacts(report: TournamentReport): [string, string][] {
  const totals = report.totals;
  return [
    ["Testnet snapshot (UTC)", report.generatedAt],
    ["Confirmed participants", String(report.participants.length)],
    ["Pending joins (not counted)", String(report.pending.joins)],
    ["Results", String(report.results.length)],
    ["Payouts", String(report.payouts.length)],
    ["Funding records", String(report.funding.length)],
    ["Refunds", String(report.refunds.length)],
    ["Ledger events", String(report.events.length)],
    ["Transaction references", String(report.transactions.length)],
    ["Lifecycle notices", String(report.notices.length)],
    ["Entry fee", report.totals.entryFee.stroops === "0" ? "Free entry" : exact(totals.entryFee)],
    ["Entry fees collected", exact(totals.entryFeesCollected)],
    ["Sponsorship funded", exact(totals.sponsorshipFunded)],
    ["Sponsorship returned", exact(totals.sponsorshipReturned)],
    ["Paid out", exact(totals.paidOut)],
    ["Refunded", exact(totals.refunded)],
    ["Prize pool (confirmed)", exact(totals.prizePool)],
  ];
}

export function isEmptyReport(report: TournamentReport): boolean {
  return (
    !report.participants.length &&
    !report.funding.length &&
    !report.payouts.length &&
    !report.refunds.length
  );
}

function details(report: TournamentReport): [string, ReportValue][] {
  const t = report.tournament;
  const e = report.escrow;
  return [
    ["Network", report.network === "testnet" ? "Stellar Testnet" : report.network],
    ["Tournament", t.name],
    ["Tournament ID", t.id],
    ["Game", t.gameTitle],
    ["Organizer public name", t.organizerPublicName ?? "Not set"],
    ["Visibility", t.visibility],
    ["Status", t.status],
    ["Asset", t.asset],
    [
      "Participant cap",
      t.maxParticipants == null
        ? "No cap"
        : `${t.participantCount} / ${t.maxParticipants} confirmed`,
    ],
    ["Created (UTC)", t.createdAt],
    ["Finalized (UTC)", t.finalizedAt ?? "--"],
    ["Cancelled (UTC)", t.cancelledAt ?? "--"],
    ["Escrow deployment", e.deployment],
    ["Escrow contract", e.contractId],
    ["Token contract", e.tokenAddress],
    ["Organizer wallet", e.organizerAddress],
    ["Referee wallet", e.refereeAddress],
    ["Payout split", e.payoutSplit],
    ["Settlement deadline (UTC)", e.settlementDeadline],
    ["Deploy transaction", e.deployTxHash],
    ...(e.initializeTxHash
      ? [["Initialize transaction", e.initializeTxHash] as [string, ReportValue]]
      : []),
    ...(report.pending.deployTxHash
      ? [["Pending deploy transaction", report.pending.deployTxHash] as [string, ReportValue]]
      : []),
  ];
}

type Columns = ReportTable["columns"];
interface Section {
  sheet: string;
  title: string;
  columns: Columns;
  rows: ReportValue[][];
  emptyText: string;
  /** Column whose value names each PDF record. */
  headingColumn: number;
}

function sections(report: TournamentReport): Section[] {
  return [
    {
      sheet: "Participants",
      title: "Participants",
      columns: [
        ["Joined (UTC)", 26],
        ["Player name", 26],
        ["Wallet address", 60],
        ["Email", 32],
        ["Email verified (UTC)", 26],
        ["Contact", 20],
        ["Join tx_hash", 68],
      ],
      rows: report.participants.map((p) => [
        p.joinedAt,
        p.name,
        p.playerAddr,
        p.email,
        p.emailVerifiedAt ?? (p.email ? "Not recorded" : null),
        p.contactNumber,
        p.joinTxHash,
      ]),
      emptyText: "No confirmed participants yet.",
      headingColumn: 1,
    },
    {
      sheet: "Results",
      title: "Results",
      columns: [
        ["Rank", 8],
        ["Player name", 26],
        ["Wallet address", 60],
        ["Share", 10],
        ["Prize", 24],
      ],
      rows: report.results.map((r) => [r.rank, r.name, r.playerAddr, r.share, r.amount]),
      emptyText: "No confirmed results yet.",
      headingColumn: 1,
    },
    {
      sheet: "Payouts",
      title: "Payouts",
      columns: [
        ["Rank", 8],
        ["Wallet address", 60],
        ["Amount", 24],
        ["tx_hash", 68],
      ],
      rows: report.payouts.map((p) => [p.rank, p.playerAddr, p.amount, p.txHash]),
      emptyText: "No payouts yet.",
      headingColumn: 1,
    },
    {
      sheet: "Funding",
      title: "Confirmed funding",
      columns: [
        ["Recorded (UTC)", 26],
        ["Type", 22],
        ["Sponsor wallet", 60],
        ["Amount", 24],
        ["Ledger", 12],
        ["tx_hash", 68],
      ],
      rows: report.funding.map((f) => [
        f.recordedAt,
        f.type,
        f.sponsorAddr,
        f.amount,
        f.ledger,
        f.txHash,
      ]),
      emptyText: "No confirmed sponsorship funding yet.",
      headingColumn: 1,
    },
    {
      sheet: "Refunds",
      title: "Refunds",
      columns: [
        ["Recorded (UTC)", 26],
        ["Player name", 26],
        ["Wallet address", 60],
        ["Amount", 24],
        ["Ledger", 12],
        ["tx_hash", 68],
      ],
      rows: report.refunds.map((r) => [
        r.recordedAt,
        r.name,
        r.playerAddr,
        r.amount,
        r.ledger,
        r.txHash,
      ]),
      emptyText: "No confirmed refunds yet.",
      headingColumn: 1,
    },
    {
      sheet: "Ledger events",
      title: "Ledger events",
      columns: [
        ["Recorded (UTC)", 26],
        ["Event", 20],
        ["Ledger", 12],
        ["tx_hash", 68],
        ["Details", 90],
      ],
      rows: report.events.map((e) => [e.createdAt, e.type, e.ledger, e.txHash, e.details]),
      emptyText: "No confirmed contract events yet.",
      headingColumn: 1,
    },
    {
      sheet: "Transactions",
      title: "Transaction references",
      columns: [
        ["Kind", 24],
        ["tx_hash", 68],
        ["Ledger", 12],
        ["Recorded (UTC)", 26],
      ],
      rows: report.transactions.map((x) => [x.kind, x.txHash, x.ledger, x.recordedAt]),
      emptyText: "No transactions yet.",
      headingColumn: 0,
    },
    {
      sheet: "Notices",
      title: "Lifecycle notices",
      columns: [
        ["Queued (UTC)", 26],
        ["Event", 20],
        ["Recipient role", 16],
        ["Recipient", 34],
        ["Status", 12],
      ],
      rows: report.notices.map((n) => [
        n.createdAt,
        n.eventType,
        n.recipientRole,
        n.recipient,
        n.status,
      ]),
      emptyText: "No lifecycle notices queued yet.",
      headingColumn: 1,
    },
  ];
}

const notes = (report: TournamentReport) => [
  ...(isEmptyReport(report) ? [EMPTY_NOTE] : []),
  SCOPE_NOTE,
  `"${PENDING_LABEL}" marks a value the ledger has not confirmed yet.`,
  TESTNET_NOTE,
];

export async function createTournamentReportXlsx(report: TournamentReport): Promise<Uint8Array> {
  return createTableWorkbook({
    title: "GGG tournament report",
    tables: sections(report).map(({ sheet, columns, rows, emptyText }) => ({
      sheet,
      columns,
      rows,
      emptyText,
    })),
    summary: [
      ...reportFacts(report),
      ...details(report),
      ...notes(report).map((note, index) => [index ? "" : "Notes", note] as [string, string]),
    ],
  });
}

export async function createTournamentReportPdf(report: TournamentReport): Promise<Uint8Array> {
  return createRecordsPdf({
    title: "GGG tournament report",
    runningHeader: `GGG / Tournament report / ${report.tournament.name}`,
    generatedAt: report.generatedAt,
    headerLines: [
      ...reportFacts(report).map(([label, value]) => `${label}: ${value}`),
      "",
      ...details(report).map(([label, value]) => `${label}: ${value ?? "--"}`),
      "",
      ...notes(report),
    ],
    sections: sections(report).map((section) => ({
      title: `${section.title} (${section.rows.length})`,
      records: section.rows.map((row, index) => ({
        heading: `#${index + 1} / ${String(row[section.headingColumn] ?? "--")}`,
        fields: section.columns.map(([label], column) => [label, row[column]]),
      })),
      emptyText: section.emptyText,
    })),
    metadata: {
      subject: `Testnet snapshot ${report.generatedAt} / tournament ${report.tournament.id}`,
      keywords: reportFacts(report).map(([label, value]) => `${label}: ${value}`),
    },
    attachment: {
      data: report,
      description: "Complete original tournament report data, including Unicode text.",
    },
  });
}
