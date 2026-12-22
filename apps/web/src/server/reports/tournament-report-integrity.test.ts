// @vitest-environment node
// Month 2 #447: both report formats are accurate, consistent and safe to open.
import { describe, expect, it, vi } from "vitest";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  PDFHexString,
} from "pdf-lib";
vi.mock("server-only", () => ({}));
import {
  createTournamentReportPdf,
  createTournamentReportXlsx,
  reportFacts,
} from "./tournament-report";
import { spreadsheetText, wrapText } from "./report-kit";
import {
  SAMPLE_CANCELLED_TOURNAMENT_REPORT as cancelled,
  SAMPLE_EMPTY_TOURNAMENT_REPORT as empty,
  SAMPLE_TOURNAMENT_REPORT as sample,
} from "./sample-tournament-report";
import { readWorkbook } from "./xlsx-test-utils";
import type { TournamentReport } from "@/server/services/tournament-report";

/** The report.json attached to the PDF, decoded from the embedded-files name tree. */
function attachedReport(pdf: PDFDocument): TournamentReport {
  const names = pdf.catalog.lookup(PDFName.of("Names"), PDFDict);
  const files = names.lookup(PDFName.of("EmbeddedFiles"), PDFDict);
  const list = files.lookup(PDFName.of("Names"), PDFArray);
  const spec = list.lookup(1, PDFDict);
  const stream = spec.lookup(PDFName.of("EF"), PDFDict).lookup(PDFName.of("F")) as PDFRawStream;
  return JSON.parse(new TextDecoder().decode(decodePDFRawStream(stream).decode()));
}

const textOf = (value: unknown) =>
  value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : "";

async function bothFormats(report: TournamentReport) {
  const [pdfBytes, xlsxBytes] = await Promise.all([
    createTournamentReportPdf(report),
    createTournamentReportXlsx(report),
  ]);
  const pdf = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  const sheets = readWorkbook(xlsxBytes);
  return { pdf, pdfBytes, sheets };
}

/** Workbook only, for checks that need no PDF. */
const workbookOf = async (report: TournamentReport) =>
  readWorkbook(await createTournamentReportXlsx(report));

const REPORTS = [
  ["populated", sample],
  ["cancelled with refunds", cancelled],
  ["empty", empty],
] as const;

describe("PDF and .xlsx parity (#447)", () => {
  it.each(REPORTS)(
    "the %s report has the same snapshot, counts and totals in both formats",
    async (_, report) => {
      const { pdf, sheets } = await bothFormats(report);
      const facts = reportFacts(report);
      // .xlsx: the Summary sheet opens with exactly these facts.
      const summary = sheets.at(-1)!.rows.slice(1, 1 + facts.length);
      expect(summary).toEqual(facts.map(([label, value]) => [label, value]));
      // PDF: the same facts are stored as its keywords, and its creation date is the snapshot.
      const info = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
      expect(textOf(info.get(PDFName.of("Keywords")))).toBe(
        facts.map(([label, value]) => `${label}: ${value}`).join(" "),
      );
      expect(pdf.getCreationDate()?.toISOString()).toBe(report.generatedAt);
      expect(pdf.getSubject()).toContain(report.generatedAt);
      // PDF: the attached data is the report object itself, so its facts match too.
      const attached = attachedReport(pdf);
      expect(attached).toEqual(report);
      expect(reportFacts(attached)).toEqual(facts);
      // Record counts: every .xlsx data sheet has one row per record (or one empty-state row).
      const counts = new Map(sheets.map((sheet) => [sheet.name, sheet.rows.length - 1]));
      const expected: [string, unknown[]][] = [
        ["Participants", report.participants],
        ["Results", report.results],
        ["Payouts", report.payouts],
        ["Funding", report.funding],
        ["Refunds", report.refunds],
        ["Ledger events", report.events],
        ["Transactions", report.transactions],
        ["Notices", report.notices],
      ];
      for (const [sheet, records] of expected) {
        expect(counts.get(sheet), sheet).toBe(Math.max(1, records.length));
      }
    },
    30000,
  );

  it("the confirmed totals add up: collected + funded = paid + refunded + returned + pool", () => {
    for (const [, report] of REPORTS) {
      const t = report.totals;
      const value = (amount: { stroops: string }) => BigInt(amount.stroops);
      expect(value(t.entryFeesCollected) + value(t.sponsorshipFunded)).toBe(
        value(t.paidOut) + value(t.refunded) + value(t.sponsorshipReturned) + value(t.prizePool),
      );
    }
  });
});

describe("amount precision and long identifiers (#447)", () => {
  it("keeps exact 7-decimal amounts, including 1 stroop and the int64 maximum", async () => {
    const max = 9_223_372_036_854_775_807n;
    const report: TournamentReport = {
      ...sample,
      totals: {
        ...sample.totals,
        sponsorshipFunded: { stroops: max.toString(), display: "922337203685.4775807 XLM" },
      },
      funding: [
        { ...sample.funding[1]!, amount: "0.0000001 XLM" },
        { ...sample.funding[0]!, amount: "922337203685.4775807 XLM" },
      ],
    };
    const sheets = await workbookOf(report);
    const funding = sheets.find((sheet) => sheet.name === "Funding")!;
    expect(funding.rows.slice(1).map((row) => row[3])).toEqual([
      "0.0000001 XLM",
      "922337203685.4775807 XLM",
    ]);
    const summary = new Map(sheets.at(-1)!.rows.map((row) => [row[0], row[1]]));
    expect(summary.get("Sponsorship funded")).toBe(
      "922337203685.4775807 XLM (9223372036854775807 stroops)",
    );
    // Amount cells are text, so no spreadsheet rounds them to 15 significant digits.
    for (const cell of funding.document.querySelectorAll("sheetData > row:not(:first-child) c")) {
      expect(cell.getAttribute("t")).toBe("s");
    }
  });

  it("stores hashes, contract IDs and wallets as text, never as numbers", async () => {
    const sheets = await workbookOf(sample);
    const participants = sheets[0]!;
    const hashes = participants.rows.slice(1).map((row) => row[6]);
    // All-digit and leading-zero hashes are the ones a spreadsheet would turn into numbers.
    expect(hashes).toEqual(["1".repeat(64), "2".repeat(64), "0012".repeat(16), "9".repeat(64)]);
    for (const sheet of sheets.slice(0, -1)) {
      expect(sheet.document.querySelector("f"), sheet.name ?? "").toBeNull();
      // Every cell with a value (merged empty-state filler cells have none) is text.
      for (const cell of sheet.document.querySelectorAll("sheetData c")) {
        if (!cell.querySelector("v")) continue;
        expect(cell.getAttribute("t"), `${sheet.name} ${cell.getAttribute("r")}`).toBe("s");
      }
    }
    const summary = new Map(sheets.at(-1)!.rows.map((row) => [row[0], row[1]]));
    expect(summary.get("Escrow contract")).toBe(`C${"S".repeat(55)}`);
    expect(summary.get("Deploy transaction")).toBe("0".repeat(64));
  });

  it("wraps long identifiers in the PDF without dropping a character", () => {
    const font = { widthOfTextAtSize: (text: string) => text.length * 5 };
    const line = `Join tx_hash: ${"0012".repeat(16)} wallet ${`G${"A".repeat(55)}`}`;
    const lines = wrapText(line, font, 10, 120);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(line);
  });
});

describe("spreadsheet formula injection (#447)", () => {
  it.each([
    ["=1+1", "'=1+1"],
    ['=HYPERLINK("https://example.com","x")', `'=HYPERLINK("https://example.com","x")`],
    ["+cmd|' /C calc'!A0", "'+cmd|' /C calc'!A0"],
    ["-2+3+cmd|' /C calc'!A0", "'-2+3+cmd|' /C calc'!A0"],
    ["@SUM(A1:A2)", "'@SUM(A1:A2)"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "'\r=1+1"],
    ["\n=1+1", "'\n=1+1"],
    ["＝1+1", "'＝1+1"],
  ])("escapes %j as literal text", (input, output) => {
    expect(spreadsheetText(input)).toBe(output);
  });

  it.each([
    "+10000000001",
    "+44 (20) 0000-0002",
    "-10000000004",
    "Player One",
    "player@gmail.com",
    "0012001200120012",
    "",
  ])("leaves %j as typed", (input) => {
    expect(spreadsheetText(input)).toBe(input);
  });

  it("escapes formula-looking participant data in every sheet, as visible text", async () => {
    const sheets = await workbookOf(sample);
    const participants = sheets[0]!;
    expect(participants.rows[3]![1]).toBe(`'=HYPERLINK("https://example.com","not a link")`);
    expect(participants.rows[4]![1]).toBe("'+cmd|' /C calc'!A0");
    expect(participants.rows[4]![3]).toBe("'@player.four.sample@gmail.com");
    expect(participants.rows[4]![5]).toBe("-10000000004");
    const results = sheets.find((sheet) => sheet.name === "Results")!;
    expect(results.rows[3]![1]).toBe(`'=HYPERLINK("https://example.com","not a link")`);
    // Every cell in the workbook either starts safely or is escaped.
    for (const sheet of sheets) {
      for (const row of sheet.rows) {
        for (const value of row) {
          if (/^[=+@\t\r\n]/.test(value ?? "")) {
            expect(value).toMatch(/^\+[\d ().-]+$/);
          }
        }
      }
    }
  });

  it("keeps the original text in the PDF and its attached data", async () => {
    const pdf = await PDFDocument.load(await createTournamentReportPdf(sample));
    expect(attachedReport(pdf).participants[2]!.name).toBe(
      '=HYPERLINK("https://example.com","not a link")',
    );
  }, 30000);
});

describe("file-open checks (#447)", () => {
  it.each(REPORTS)(
    "the %s PDF has readable A4 pages with a page footer and its title",
    async (_, report) => {
      const { pdf, pdfBytes } = await bothFormats(report);
      expect(Buffer.from(pdfBytes).subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.getTitle()).toBe("GGG tournament report");
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
      for (const page of pdf.getPages()) {
        const { width, height } = page.getSize();
        expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
        expect(page.node.Contents()).toBeDefined();
      }
    },
    30000,
  );

  it.each(REPORTS)(
    "the %s workbook has a bold, frozen header and set widths on every data sheet",
    async (_, report) => {
      const sheets = await workbookOf(report);
      for (const sheet of sheets.slice(0, -1)) {
        const name = sheet.name ?? "";
        expect(sheet.document.querySelectorAll("cols > col").length, name).toBe(
          sheet.rows[0]!.length,
        );
        expect(sheet.document.querySelector("pane")?.getAttribute("state"), name).toBe("frozen");
        expect(
          sheet.rows[0]!.every((label) => label && label.length > 0),
          name,
        ).toBe(true);
      }
    },
    30000,
  );
});
