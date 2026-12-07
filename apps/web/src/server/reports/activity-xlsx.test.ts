import { describe, expect, it, vi } from "vitest";
import { inflateRawSync } from "node:zlib";
vi.mock("server-only", () => ({}));
import { createActivityXlsx, reportColumns, type ActivityReport } from "./activity-report";
import { activitySourceSchema } from "@/lib/validation/admin-activity";

// Inspect the actual XLSX ZIP contents so a valid but empty workbook cannot pass.
function readWorkbook(bytes: Uint8Array) {
  const zip = Buffer.from(bytes);
  const files = new Map<string, string>();
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(end).toBeGreaterThanOrEqual(0);
  let offset = zip.readUInt32LE(end + 16);
  const count = zip.readUInt16LE(end + 10);
  for (let index = 0; index < count; index++) {
    expect(zip.readUInt32LE(offset)).toBe(0x02014b50);
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    const local = zip.readUInt32LE(offset + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const compressed = zip.subarray(start, start + size);
    expect([0, 8]).toContain(method);
    files.set(name, (method === 8 ? inflateRawSync(compressed) : compressed).toString("utf8"));
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  const xml = (name: string) => {
    expect(files.has(name)).toBe(true);
    const document = new DOMParser().parseFromString(files.get(name)!, "application/xml");
    expect(document.querySelector("parsererror")).toBeNull();
    return document;
  };
  const strings = Array.from(xml("xl/sharedStrings.xml").querySelectorAll("si"), (s) =>
    Array.from(s.querySelectorAll("t"), (t) => t.textContent).join(""),
  );
  return Array.from(xml("xl/workbook.xml").querySelectorAll("sheet"), (sheet, index) => {
    const document = xml(`xl/worksheets/sheet${index + 1}.xml`);
    const rows = Array.from(document.querySelectorAll("sheetData > row"), (row) =>
      Array.from(row.querySelectorAll("c"), (cell) => {
        const value = cell.querySelector("v")?.textContent ?? "";
        return cell.getAttribute("t") === "s" ? strings[Number(value)] : value;
      }),
    );
    return { name: sheet.getAttribute("name"), rows, document };
  });
}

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
describe("XLSX report contents", () => {
  it("opens XLSX on all record details and preserves literal text and precision", async () => {
    const bytes = await createActivityXlsx(sample);
    const [activity, summary] = readWorkbook(bytes);
    expect(activity!.name).toBe("Activity");
    expect(summary!.name).toBe("Summary");
    expect(activity!.rows).toEqual([
      reportColumns.map(([, label]) => label),
      ...sample.items.map((item) => reportColumns.map(([key]) => item[key] ?? "")),
    ]);
    expect(activity!.document.querySelector("pane")?.getAttribute("state")).toBe("frozen");
    expect(activity!.document.querySelectorAll("f, hyperlink")).toHaveLength(0);
    expect(summary!.rows).toContainEqual(["Exported records", "12"]);
  });
  it.each(activitySourceSchema.options)(
    "includes filtered %s records and the selected filters in XLSX",
    async (source) => {
      const report: ActivityReport = {
        ...sample,
        source,
        search: "Player & <Cup>",
        days: 7,
        items: [{ ...sample.items[0]!, id: `${source}-filtered`, details: `${source} details` }],
      };
      const [activity, summary] = readWorkbook(await createActivityXlsx(report));
      expect(activity!.rows).toHaveLength(2);
      expect(activity!.rows[1]).toContain(`${source}-filtered`);
      expect(activity!.rows[1]).toContain(`${source} details`);
      expect(summary!.rows).toEqual(
        expect.arrayContaining([
          ["Source", source],
          ["Search", report.search],
          ["Analytics window (days)", source === "analytics" ? "7" : "Not applicable"],
          ["Exported records", "1"],
        ]),
      );
    },
  );
  it("shows an explicit empty XLSX result with the applied filters", async () => {
    const [activity, summary] = readWorkbook(
      await createActivityXlsx({ ...sample, search: "no-such-player", items: [] }),
    );
    expect(activity!.rows[1]?.[0]).toBe("No matching records.");
    expect(activity!.rows).toHaveLength(2);
    expect(summary!.rows).toContainEqual(["Exported records", "0"]);
    expect(summary!.rows).toContainEqual(["Search", "no-such-player"]);
  });
  it("records all selected filters in the XLSX summary", async () => {
    const [, summary] = readWorkbook(
      await createActivityXlsx({
        ...sample,
        source: "analytics",
        startDate: "2026-10-01",
        endDate: "2026-10-23",
        role: ["PLAYER", "REFEREE"],
        status: ["REPORTED", "CONFIRMED"],
        activity: ["wallet_connected"],
      }),
    );
    expect(summary!.rows).toEqual(
      expect.arrayContaining([
        ["From (UTC)", "2026-10-01"],
        ["Through (UTC)", "2026-10-23"],
        ["Role", "PLAYER, REFEREE"],
        ["Status", "REPORTED, CONFIRMED"],
        ["Activity", "wallet_connected"],
        ["Analytics window (days)", "Not applicable"],
      ]),
    );
  });
});
