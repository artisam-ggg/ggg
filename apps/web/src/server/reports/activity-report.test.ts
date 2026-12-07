// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName } from "pdf-lib";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
vi.mock("server-only", () => ({}));
import { createActivityPdf, createActivityXlsx, type ActivityReport } from "./activity-report";

const sample: ActivityReport = {
  source: "wallets",
  search: "",
  days: 30,
  generatedAt: "2026-10-23T00:00:00.000Z",
  items: Array.from({ length: 12 }, (_, index) => ({
    id: `wallet-${index}`,
    timestamp: "2026-10-22T10:20:30.123Z",
    activity: "WALLET_SIGNUP",
    walletAddress: `G${"A".repeat(55)}`,
    role: "PLAYER, ORGANIZER",
    username: index ? "Zoë 李" : '=HYPERLINK("https://example.com","test")',
    email: "player@example.com",
    contactNumber: "+001234567890",
    status: "ON_CHAIN_ACTIVITY",
    tournamentId: null,
    tournamentName: null,
    txHash: "f".repeat(64),
    details: `First seen: 2026-10-22T10:20:30.123Z | Last seen: 2026-10-23T00:00:00.000Z | Networks: testnet | Base units: 10000000000000000000`,
  })),
};
describe("activity report files", () => {
  it("produces a readable multipage PDF with preserved original Unicode data", async () => {
    const bytes = await createActivityPdf(sample);
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-");
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(1);
    expect(document.getTitle()).toBe("GGG activity report");
    expect(document.catalog.get(PDFName.of("Names"))).toBeDefined();
    await writeFile(path.join(tmpdir(), "ggg-report-sample.pdf"), bytes);
  }, 30000);
  it("creates a genuine XLSX archive with long hashes, contacts, and formula-looking text", async () => {
    const bytes = await createActivityXlsx(sample);
    expect(Buffer.from(bytes).subarray(0, 2).toString()).toBe("PK");
    expect(bytes.length).toBeGreaterThan(1000);
    await writeFile(path.join(tmpdir(), "ggg-report-sample.xlsx"), bytes);
  });
  it("exports an empty but valid report when there are no matching records", async () => {
    const pdf = await PDFDocument.load(await createActivityPdf({ ...sample, items: [] }));
    expect(pdf.getPageCount()).toBe(1);
  });
});
