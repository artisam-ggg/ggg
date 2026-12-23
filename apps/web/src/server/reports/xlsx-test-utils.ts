import { expect } from "vitest";
import { inflateRawSync } from "node:zlib";

// Node-environment tests (PDF and integration tests) have no DOMParser; take
// jsdom's. The specifier is a variable because jsdom ships no type declarations.
const jsdomModule = "jsdom";
const XmlParser: typeof DOMParser =
  globalThis.DOMParser ??
  new (
    (await import(jsdomModule)) as {
      JSDOM: new () => { window: { DOMParser: typeof DOMParser } };
    }
  ).JSDOM().window.DOMParser;

// Inspect the actual XLSX ZIP contents so a valid but empty workbook cannot pass.
export function readWorkbook(bytes: Uint8Array) {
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
    const document = new XmlParser().parseFromString(files.get(name)!, "application/xml");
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
