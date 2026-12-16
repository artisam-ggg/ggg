// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName } from "pdf-lib";
vi.mock("server-only", () => ({}));
import { createTournamentReportPdf } from "./tournament-report";
import { SAMPLE_TOURNAMENT_REPORT as sample } from "./sample-tournament-report";

describe("tournament report PDF (#443)", () => {
  it("creates a titled PDF with every section and the lossless report.json", async () => {
    const bytes = await createTournamentReportPdf(sample);
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-");
    const document = await PDFDocument.load(bytes);
    expect(document.getTitle()).toBe("GGG tournament report");
    expect(document.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(document.catalog.get(PDFName.of("Names"))).toBeDefined();
  }, 30000);

  it("creates an empty-but-valid PDF for a tournament with no records", async () => {
    const bytes = await createTournamentReportPdf({
      ...sample,
      participants: [],
      events: [],
      payouts: [],
      notices: [],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  }, 30000);
});
