import "server-only";
import type { AdminActivityItem } from "@/server/services/admin-activity";
import { activityFilterLabels, type ActivityFilters } from "@/lib/validation/admin-activity";
import { createRecordsPdf, createTableWorkbook } from "./report-kit";

export { pdfText, wrapText } from "./report-kit";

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
  return createTableWorkbook({
    title: "GGG activity report",
    tables: [
      {
        sheet: "Activity",
        columns: reportColumns.map(([, label, width]) => [label, width] as const),
        rows: report.items.map((item) => reportColumns.map(([key]) => item[key])),
        emptyText: "No matching records.",
      },
    ],
    summary: [
      ["Generated (UTC)", report.generatedAt],
      ["Source", report.source],
      ["Search", report.search || "All records"],
      [
        "Analytics window (days)",
        report.source === "analytics" && !report.startDate && !report.endDate
          ? String(report.days)
          : "Not applicable",
      ],
      ...activityFilterLabels(report).map(([label, value]) => [label!, value] as [string, string]),
      ["Exported records", report.items.length],
      ["Scope", "All matching records; page cursor and display row limit are ignored."],
      [
        "Wallet signups",
        "One signup per unique wallet address. A wallet is not a verified individual or an account permission.",
      ],
      ["Data", report.notice || "Details reflect the information recorded by GGG at export time."],
    ],
  });
}

export async function createActivityPdf(report: ActivityReport): Promise<Uint8Array> {
  return createRecordsPdf({
    title: "GGG activity report",
    runningHeader: "GGG / Activity report",
    generatedAt: report.generatedAt,
    headerLines: [
      `Generated (UTC): ${report.generatedAt}`,
      `Source: ${report.source} | Records: ${report.items.length}`,
      `Search: ${report.search || "All records"}${report.source === "analytics" && !report.startDate && !report.endDate ? ` | Last ${report.days} days` : ""}`,
      ...activityFilterLabels(report).map(([label, value]) => `${label}: ${value}`),
      "All matching records. Display pagination is excluded from the export.",
      ...(report.notice ? [report.notice] : []),
    ],
    sections: [
      {
        emptyText: "No matching records.",
        records: report.items.map((item, index) => ({
          heading: `Record ${index + 1} / ${item.activity}`,
          fields: reportColumns.map(([key, label]) => [label, item[key]]),
        })),
      },
    ],
    attachment: {
      data: report,
      description: "Complete original activity report data, including Unicode text.",
    },
  });
}
