import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import writeXlsxFile, { type SheetData, type CellObject } from "write-excel-file/node";

/**
 * Shared PDF and XLSX rendering for GGG reports. Extracted from the admin
 * activity export so the Month 2 owner-only tournament report (#443) reuses
 * the same fonts, Unicode handling, formula-safe text cells and layout.
 */

export type ReportValue = string | number | null | undefined;

export interface ReportTable {
  sheet: string;
  /** [header label, column width] */
  columns: readonly (readonly [string, number])[];
  rows: ReportValue[][];
  emptyText: string;
}

export interface ReportWorkbook {
  title: string;
  tables: ReportTable[];
  summary: [string, ReportValue][];
}

const cellText = (value: ReportValue) =>
  value === null || value === undefined ? "" : String(value);

/**
 * Characters that make a spreadsheet treat a cell as a formula or command
 * when it is retyped, pasted, or saved as CSV: = + - @, tab, CR and LF, and
 * their full-width forms (Month 2 #447, OWASP "CSV injection").
 */
const FORMULA_TRIGGER = /^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;
/** A plain signed number or phone number such as "+1 (555) 010-0000". It cannot call anything. */
const PLAIN_NUMBER = /^[+-]?\d[\d ().-]*$/;

/**
 * Spreadsheet-safe literal text. A value starting with a formula trigger gets
 * a leading apostrophe, so it stays visible text and is never evaluated,
 * even after it is copied out of its explicit text cell. Plain numbers and
 * phone numbers are left as typed. Exported for tests and the PDF parity check.
 */
export function spreadsheetText(value: ReportValue): string {
  const text = cellText(value);
  return FORMULA_TRIGGER.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
}

/**
 * Data sheets first (so previews open on records), then a Summary sheet.
 * Every data cell is an explicit text cell: leading zeros, full hashes,
 * long numeric identifiers and exact amounts stay as typed, with no formulas
 * or external links created. Formula-looking input is also escaped
 * (`spreadsheetText`), so it stays literal if copied out of the workbook.
 */
export async function createTableWorkbook(workbook: ReportWorkbook): Promise<Uint8Array> {
  const summary: SheetData = [
    [{ value: workbook.title, fontSize: 20, fontWeight: "bold", columnSpan: 2 }],
    ...workbook.summary.map(([label, value]) => [spreadsheetText(label), spreadsheetText(value)]),
  ];
  const styledSummary: SheetData = summary.map((row, index) =>
    row.map((cell) => {
      const value = typeof cell === "object" && cell !== null ? (cell as CellObject).value : cell;
      return {
        ...(typeof cell === "object" && cell !== null
          ? (cell as CellObject)
          : { value: value ?? "" }),
        wrap: true,
        alignVertical: "top",
        height:
          index === 0 ? 38 : Math.max(26, Math.ceil(String(row[1] ?? "").length / 100) * 15 + 10),
        ...(index === 0 ? { backgroundColor: "#172239", textColor: "#FFFFFF" } : {}),
      };
    }),
  );
  const sheets = workbook.tables.map((table) => {
    const header: CellObject[] = table.columns.map(([label]) => ({
      value: label,
      type: String,
      fontWeight: "bold",
      textColor: "#FFFFFF",
      backgroundColor: "#172239",
      height: 30,
      wrap: true,
      alignVertical: "center",
    }));
    const rows: SheetData = [
      header,
      ...table.rows.map((row, index) =>
        table.columns.map((_, column) => ({
          value: spreadsheetText(row[column]),
          type: String,
          format: "@",
          wrap: true,
          alignVertical: "top" as const,
          height: 64,
          fontSize: 10,
          backgroundColor: index % 2 ? "#F0F4F8" : "#FFFFFF",
        })),
      ),
    ];
    if (!table.rows.length) {
      rows.push([
        {
          value: table.emptyText,
          type: String,
          columnSpan: table.columns.length,
          height: 36,
          alignVertical: "center",
        },
      ]);
    }
    return {
      sheet: table.sheet,
      data: rows,
      columns: table.columns.map(([, width]) => ({ width })),
      stickyRowsCount: 1,
      showGridLines: false,
      orientation: "landscape" as const,
    };
  });
  return new Uint8Array(
    await writeXlsxFile([
      ...sheets,
      {
        sheet: "Summary",
        data: styledSummary,
        columns: [{ width: 30 }, { width: 105 }],
        showGridLines: false,
      },
    ]).toBuffer(),
  );
}

export function pdfText(value: string, characters: Set<number>): string {
  return Array.from(value)
    .map((character) => {
      if (character === "\n") return "\n";
      if (character === "\t") return "    ";
      const point = character.codePointAt(0)!;
      return characters.has(point) && point >= 32
        ? character
        : `[U+${point.toString(16).toUpperCase().padStart(4, "0")}]`;
    })
    .join("");
}

export function wrapText(
  text: string,
  font: Pick<PDFFont, "widthOfTextAtSize">,
  size: number,
  width: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    // Character-based wrapping also handles long unbroken addresses and hashes.
    for (const character of paragraph) {
      if (line && font.widthOfTextAtSize(line + character, size) > width) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
    lines.push(line);
  }
  return lines;
}

export interface RecordsPdfSection {
  /** Optional heading drawn before the section's records. */
  title?: string;
  records: { heading: string; fields: [string, ReportValue][] }[];
  emptyText: string;
}

export interface RecordsPdf {
  /** Document title, drawn large on page 1 and stored as PDF metadata. */
  title: string;
  /** Short running header on continuation pages, e.g. "GGG / Activity report". */
  runningHeader: string;
  generatedAt: string;
  /** Muted lines under the title. */
  headerLines: string[];
  sections: RecordsPdfSection[];
  /** Optional PDF document metadata (Subject and Keywords). */
  metadata?: { subject?: string; keywords?: string[] };
  /** Original data attached as report.json (lossless, including Unicode). */
  attachment: { data: unknown; description: string };
}

/** A4 portrait PDF of labelled records, with a lossless report.json attachment. */
export async function createRecordsPdf(doc: RecordsPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fontBytes = await readFile(
    path.join(process.cwd(), "src/server/reports/fonts/NotoSans-Regular.ttf"),
  );
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const characters = new Set(font.getCharacterSet());
  const originalCharacters = new Set(characters);
  const contents = JSON.stringify(doc.attachment.data);
  let cjkFont: PDFFont | undefined;
  if (
    Array.from(contents).some(
      (character) => character.codePointAt(0)! > 255 && !characters.has(character.codePointAt(0)!),
    )
  ) {
    const cjkBytes = await readFile(
      path.join(process.cwd(), "src/server/reports/fonts/NotoSansSC-Regular.ttf"),
    );
    cjkFont = await pdf.embedFont(cjkBytes, { subset: true });
    for (const point of cjkFont.getCharacterSet()) characters.add(point);
  }
  const textRuns = (text: string) => {
    const runs: { text: string; font: PDFFont }[] = [];
    for (const character of text) {
      const selected = originalCharacters.has(character.codePointAt(0)!) ? font : (cjkFont ?? font);
      const last = runs.at(-1);
      if (last?.font === selected) last.text += character;
      else runs.push({ text: character, font: selected });
    }
    return runs;
  };
  const metrics = {
    widthOfTextAtSize: (text: string, size: number) =>
      textRuns(text).reduce((total, run) => total + run.font.widthOfTextAtSize(run.text, size), 0),
  };
  pdf.setTitle(doc.title);
  pdf.setAuthor("GGG");
  pdf.setCreationDate(new Date(doc.generatedAt));
  pdf.setModificationDate(new Date(doc.generatedAt));
  if (doc.metadata?.subject) pdf.setSubject(doc.metadata.subject);
  if (doc.metadata?.keywords) pdf.setKeywords(doc.metadata.keywords);
  const width = 595.28,
    height = 841.89,
    margin = 42;
  const ink = rgb(0.1, 0.14, 0.22),
    muted = rgb(0.35, 0.39, 0.45),
    gold = rgb(0.74, 0.48, 0.04);
  let page = pdf.addPage([width, height]);
  let y = height - margin;
  let currentRecord = "";
  const newPage = () => {
    page = pdf.addPage([width, height]);
    y = height - margin;
    page.drawText(doc.runningHeader, { x: margin, y, size: 11, font, color: muted });
    y -= 25;
    if (currentRecord) {
      page.drawText(`${currentRecord} (continued)`, { x: margin, y, size: 11, font, color: gold });
      y -= 22;
    }
  };
  const draw = (value: string, size = 10, color = ink) => {
    for (const line of wrapText(pdfText(value, characters), metrics, size, width - margin * 2)) {
      if (y < 58) newPage();
      let x = margin;
      for (const run of textRuns(line)) {
        page.drawText(run.text, { x, y, size, font: run.font, color });
        x += run.font.widthOfTextAtSize(run.text, size);
      }
      y -= size * 1.45;
    }
  };
  draw(doc.title, 23);
  y -= 6;
  for (const line of doc.headerLines) draw(line, 9, muted);
  if (
    Array.from(contents).some(
      (character) => character.codePointAt(0)! >= 32 && !characters.has(character.codePointAt(0)!),
    )
  ) {
    draw(
      "Some characters use Unicode escapes; original text is included in the attached report.json.",
      8,
      muted,
    );
  }
  y -= 18;
  for (const section of doc.sections) {
    currentRecord = "";
    if (section.title) {
      if (y < 150) newPage();
      draw(section.title, 15);
      y -= 8;
    }
    if (!section.records.length) {
      draw(section.emptyText, 12);
      y -= 18;
    }
    for (const record of section.records) {
      currentRecord = "";
      const lines = record.fields.map(([label, value]) => `${label}: ${cellText(value) || "--"}`);
      const recordHeight =
        45 +
        lines.reduce(
          (total, line) =>
            total +
            wrapText(pdfText(line, characters), metrics, 10, width - margin * 2).length * 14.5,
          0,
        );
      if (y < 150 || (recordHeight < height - margin - 85 && y - recordHeight < 58)) newPage();
      currentRecord = record.heading.split(" / ")[0]!;
      draw(record.heading, 12, gold);
      y -= 5;
      for (const line of lines) draw(line);
      y -= 20;
      if (y > 55)
        page.drawLine({
          start: { x: margin, y },
          end: { x: width - margin, y },
          thickness: 0.5,
          color: rgb(0.83, 0.86, 0.9),
        });
      y -= 22;
    }
  }
  for (const [index, sheet] of pdf.getPages().entries()) {
    sheet.drawText(`GGG | ${index + 1} / ${pdf.getPageCount()}`, {
      x: margin,
      y: 28,
      size: 8,
      font,
      color: muted,
    });
  }
  await pdf.attach(
    new TextEncoder().encode(JSON.stringify(doc.attachment.data, null, 2)),
    "report.json",
    { mimeType: "application/json", description: doc.attachment.description },
  );
  return pdf.save();
}
