import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createTournamentReportXlsx, EMPTY_NOTE } from "./tournament-report";
import {
  SAMPLE_CANCELLED_TOURNAMENT_REPORT as cancelled,
  SAMPLE_EMPTY_TOURNAMENT_REPORT as empty,
  SAMPLE_TOURNAMENT_REPORT as sample,
} from "./sample-tournament-report";
import { readWorkbook } from "./xlsx-test-utils";

const SHEETS = [
  "Participants",
  "Results",
  "Payouts",
  "Funding",
  "Refunds",
  "Ledger events",
  "Transactions",
  "Notices",
  "Summary",
];

const summaryOf = (rows: (string | undefined)[][]) =>
  new Map(rows.slice(1).map((row) => [row[0] ?? "", row[1] ?? ""]));

describe("tournament report workbook (#443, #446)", () => {
  it("has one sheet per section, data first and Summary last", async () => {
    const sheets = readWorkbook(await createTournamentReportXlsx(sample));
    expect(sheets.map((sheet) => sheet.name)).toEqual(SHEETS);
  });

  it("lists participants with names and verified emails for the owner", async () => {
    const [participants] = readWorkbook(await createTournamentReportXlsx(sample));
    expect(participants!.rows[0]).toEqual([
      "Joined (UTC)",
      "Player name",
      "Wallet address",
      "Email",
      "Email verified (UTC)",
      "Contact",
      "Join tx_hash",
    ]);
    expect(participants!.rows).toHaveLength(1 + sample.participants.length);
    expect(participants!.rows[1]).toEqual([
      "2026-12-17T10:02:11.000Z",
      "Player One",
      `G${"A".repeat(55)}`,
      "player.one.sample@gmail.com",
      "2026-12-17T10:02:11.000Z",
      "+10000000001",
      "1".repeat(64),
    ]);
    expect(participants!.rows[2]![1]).toBe("Zoë 李");
    // A participant from before verification proofs were recorded is labelled, not hidden.
    expect(participants!.rows[4]![4]).toBe("Not recorded");
  });

  it("includes event and escrow details, results, funding, payouts and transactions", async () => {
    const sheets = readWorkbook(await createTournamentReportXlsx(sample));
    const byName = new Map(sheets.map((sheet) => [sheet.name, sheet.rows]));
    expect(byName.get("Results")!.slice(1)).toEqual([
      ["1", "Player One", `G${"A".repeat(55)}`, "60%", "24.0000001 XLM"],
      ["2", "Zoë 李", `G${"B".repeat(55)}`, "30%", "12.0000000 XLM"],
      [
        "3",
        `'=HYPERLINK("https://example.com","not a link")`,
        `G${"C".repeat(55)}`,
        "10%",
        "4.0000000 XLM",
      ],
    ]);
    expect(
      byName
        .get("Payouts")!
        .slice(1)
        .map((row) => row[3]),
    ).toEqual(["f".repeat(64), "f".repeat(64), "f".repeat(64)]);
    expect(
      byName
        .get("Funding")!
        .slice(1)
        .map((row) => row[3]),
    ).toEqual(["20.0000000 XLM", "0.0000001 XLM"]);
    expect(byName.get("Refunds")![1]![0]).toBe("No confirmed refunds yet.");
    expect(
      byName
        .get("Transactions")!
        .slice(1)
        .map((row) => row[0]),
    ).toEqual([
      "Escrow deployment",
      "Join",
      "Join",
      "Sponsorship funding",
      "Sponsorship funding",
      "Join",
      "Join",
      "Finalize and payout",
    ]);
    const summary = summaryOf(byName.get("Summary")!);
    expect(summary.get("Testnet snapshot (UTC)")).toBe("2026-12-23T09:00:00.000Z");
    expect(summary.get("Network")).toBe("Stellar Testnet");
    expect(summary.get("Escrow contract")).toBe(`C${"S".repeat(55)}`);
    expect(summary.get("Referee wallet")).toBe(`G${"R".repeat(55)}`);
    expect(summary.get("Payout split")).toBe("#1 60% / #2 30% / #3 10%");
    expect(summary.get("Entry fees collected")).toBe("20.0000000 XLM (200000000 stroops)");
    expect(summary.get("Sponsorship funded")).toBe("20.0000001 XLM (200000001 stroops)");
    expect(summary.get("Paid out")).toBe("40.0000001 XLM (400000001 stroops)");
    expect(summary.get("Prize pool (confirmed)")).toBe("0.0000000 XLM (0 stroops)");
    expect(summary.get("Pending joins (not counted)")).toBe("1");
    expect(summary.get("Participant cap")).toBe("4 / 16 confirmed");
    const text = [...summary.values()].join("\n");
    expect(text).toContain("nothing here is production traction");
    expect(text).not.toContain(EMPTY_NOTE);
  });

  it("lists refunds and returned sponsorship for a cancelled event", async () => {
    const sheets = readWorkbook(await createTournamentReportXlsx(cancelled));
    const byName = new Map(sheets.map((sheet) => [sheet.name, sheet.rows]));
    expect(
      byName
        .get("Refunds")!
        .slice(1)
        .map((row) => [row[1], row[3]]),
    ).toEqual([
      ["Player One", "2.5000000 XLM"],
      ["Zoë 李", "2.5000000 XLM"],
    ]);
    expect(
      byName
        .get("Funding")!
        .slice(1)
        .map((row) => row[1]),
    ).toEqual(["Sponsorship funded", "Sponsorship returned"]);
    expect(summaryOf(byName.get("Summary")!).get("Refunded")).toBe(
      "5.0000000 XLM (50000000 stroops)",
    );
  });

  it("creates a valid workbook for an event with no confirmed records", async () => {
    const sheets = readWorkbook(await createTournamentReportXlsx(empty));
    expect(sheets.map((sheet) => sheet.name)).toEqual(SHEETS);
    const byName = new Map(sheets.map((sheet) => [sheet.name, sheet.rows]));
    expect(byName.get("Participants")![1]![0]).toBe("No confirmed participants yet.");
    expect(byName.get("Results")![1]![0]).toBe("No confirmed results yet.");
    expect(byName.get("Payouts")![1]![0]).toBe("No payouts yet.");
    const summary = summaryOf(byName.get("Summary")!);
    expect(summary.get("Confirmed participants")).toBe("0");
    expect(summary.get("Pending joins (not counted)")).toBe("1");
    expect(summary.get("Prize pool (confirmed)")).toBe("0.0000000 XLM (0 stroops)");
    expect([...summary.values()]).toContain(EMPTY_NOTE);
  });
});
