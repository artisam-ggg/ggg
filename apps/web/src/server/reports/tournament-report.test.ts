import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createTournamentReportXlsx } from "./tournament-report";
import { SAMPLE_TOURNAMENT_REPORT as sample } from "./sample-tournament-report";
import { readWorkbook } from "./xlsx-test-utils";

describe("tournament report workbook (#443)", () => {
  it("creates a workbook with Participants, Ledger events, Payouts, Notices and Summary", async () => {
    const sheets = readWorkbook(await createTournamentReportXlsx(sample));
    expect(sheets.map((sheet) => sheet.name)).toEqual([
      "Participants",
      "Ledger events",
      "Payouts",
      "Notices",
      "Summary",
    ]);
    const [participants, events, payouts, notices, summary] = sheets;
    expect(participants!.rows[0]).toEqual([
      "Joined (UTC)",
      "Player name",
      "Wallet address",
      "Email",
      "Contact",
      "Join tx_hash",
    ]);
    expect(participants!.rows).toHaveLength(4);
    // Phone numbers and formula-looking names stay as plain text, never formulas.
    expect(participants!.rows[1]).toContain("+10000000001");
    expect(participants!.rows[3]![1]).toBe('=HYPERLINK("https://example.com","not a link")');
    expect(participants!.document.querySelector("f")).toBeNull();
    expect(participants!.rows[2]![1]).toBe("Zoë 李");
    expect(events!.rows.slice(1).map((row) => row[1])).toEqual([
      "REGISTERED",
      "REGISTERED",
      "PRIZE_FUNDED",
      "REGISTERED",
    ]);
    expect(payouts!.rows[1]![0]).toBe("No payouts yet.");
    expect(notices!.rows).toHaveLength(4);
    const summaryText = summary!.rows.map((row) => row.join(" ")).join("\n");
    expect(summaryText).toContain("Stellar Testnet");
    expect(summaryText).toContain("35.0000000 XLM");
    expect(summaryText).toContain("3 / 16");
    expect(summaryText).toContain("nothing here is production traction");
  });
});
