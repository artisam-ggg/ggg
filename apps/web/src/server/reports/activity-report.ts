import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import writeXlsxFile, { type SheetData, type CellObject } from "write-excel-file/node";
import type { AdminActivityItem } from "@/server/services/admin-activity";
import { activityFilterLabels, type ActivityFilters } from "@/lib/validation/admin-activity";

export interface ActivityReport extends Partial<ActivityFilters> {
  source: string;
  search: string;
  days: number;
  generatedAt: string;
  items: AdminActivityItem[];
  notice?: string;
}

export const reportColumns = [
  ["timestamp", "Time (UTC)", 28],
  ["activity", "Activity", 30],
  ["walletAddress", "Wallet address", 60],
  ["role", "Roles", 24],
  ["username", "Username / player name", 30],
  ["email", "Email", 34],
  ["contactNumber", "Contact", 24],
  ["status", "Status", 24],
  ["tournamentId", "Tournament ID", 30],
  ["tournamentName", "Tournament", 30],
  ["txHash", "tx_hash", 68],
  ["details", "Details", 100],
  ["id", "Record ID", 60],
] as const satisfies readonly (readonly [keyof AdminActivityItem, string, number])[];

export async function createActivityXlsx(report: ActivityReport): Promise<Uint8Array> {
  const summary: SheetData = [
    [{ value: "GGG activity report", fontSize: 20, fontWeight: "bold", columnSpan: 2 }],
    ["Generated (UTC)", report.generatedAt],
    ["Source", report.source],
    ["Search", report.search || "All records"],
    [
      "Analytics window (days)",
      report.source === "analytics" && !report.startDate && !report.endDate
        ? String(report.days)
        : "Not applicable",
    ],
    ...activityFilterLabels(report),
    ["Exported records", report.items.length],
    ["Scope", "All matching records; page cursor and display row limit are ignored."],
    [
      "Wallet signups",
      "One signup per unique wallet address. A wallet is not a verified individual or an account permission.",
    ],
    ["Data", report.notice || "Details reflect the information recorded by GGG at export time."],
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
  const header: CellObject[] = reportColumns.map(([, label]) => ({
    value: label,
    type: String,
    fontWeight: "bold",
    textColor: "#FFFFFF",
    backgroundColor: "#172239",
    height: 30,
    wrap: true,
    alignVertical: "center",
  }));
  // Explicit String cells preserve leading zeros, full hashes, Unicode, phone numbers,
  // and formula-looking user input without creating formulas or external hyperlinks.
  const rows: SheetData = [
    header,
    ...report.items.map((item, index) =>
      reportColumns.map(([key]) => ({
        value: item[key] ?? "",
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
  if (!report.items.length) {
    rows.push([
      {
        value: "No matching records.",
        type: String,
        columnSpan: reportColumns.length,
        height: 36,
        alignVertical: "center",
      },
    ]);
  }
  return new Uint8Array(
    await writeXlsxFile([
      // Open on the matching records, including in viewers that preview only the first sheet.
      {
        sheet: "Activity",
        data: rows,
        columns: reportColumns.map(([, , width]) => ({ width })),
        stickyRowsCount: 1,
        showGridLines: false,
        orientation: "landscape",
      },
      {
        sheet: "Summary",
        data: styledSummary,
        columns: [{ width: 30 }, { width: 105 }],
        showGridLines: false,
      },
    ]).toBuffer(),
  );
}

function pdfText(value: string, characters: Set<number>): string {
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

function wrapText(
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

export async function createActivityPdf(report: ActivityReport): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fontBytes = await readFile(
    path.join(process.cwd(), "src/server/reports/fonts/NotoSans-Regular.ttf"),
  );
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const characters = new Set(font.getCharacterSet());
  const originalCharacters = new Set(characters);
  const contents = JSON.stringify(report);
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
  pdf.setTitle("GGG activity report");
  pdf.setAuthor("GGG");
  pdf.setCreationDate(new Date(report.generatedAt));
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
    page.drawText("GGG / Activity report", { x: margin, y, size: 11, font, color: muted });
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
  draw("GGG activity report", 23);
  y -= 6;
  draw(`Generated (UTC): ${report.generatedAt}`, 9, muted);
  draw(`Source: ${report.source} | Records: ${report.items.length}`, 9, muted);
  draw(
    `Search: ${report.search || "All records"}${report.source === "analytics" && !report.startDate && !report.endDate ? ` | Last ${report.days} days` : ""}`,
    9,
    muted,
  );
  for (const [label, value] of activityFilterLabels(report)) draw(`${label}: ${value}`, 9, muted);
  draw("All matching records. Display pagination is excluded from the export.", 9, muted);
  if (report.notice) draw(report.notice, 9, muted);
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
  if (!report.items.length) draw("No matching records.", 12);
  report.items.forEach((item, index) => {
    currentRecord = "";
    const recordHeight =
      45 +
      reportColumns.reduce(
        (total, [key, label]) =>
          total +
          wrapText(
            pdfText(`${label}: ${item[key] || "--"}`, characters),
            metrics,
            10,
            width - margin * 2,
          ).length *
            14.5,
        0,
      );
    if (y < 150 || (recordHeight < height - margin - 85 && y - recordHeight < 58)) newPage();
    currentRecord = `Record ${index + 1}`;
    draw(`${currentRecord} / ${item.activity}`, 12, gold);
    y -= 5;
    for (const [key, label] of reportColumns) draw(`${label}: ${item[key] || "--"}`);
    y -= 20;
    if (y > 55)
      page.drawLine({
        start: { x: margin, y },
        end: { x: width - margin, y },
        thickness: 0.5,
        color: rgb(0.83, 0.86, 0.9),
      });
    y -= 22;
  });
  for (const [index, sheet] of pdf.getPages().entries()) {
    sheet.drawText(`GGG | ${index + 1} / ${pdf.getPageCount()}`, {
      x: margin,
      y: 28,
      size: 8,
      font,
      color: muted,
    });
  }
  await pdf.attach(new TextEncoder().encode(JSON.stringify(report, null, 2)), "report.json", {
    mimeType: "application/json",
    description: "Complete original activity report data, including Unicode text.",
  });
  return pdf.save();
}
