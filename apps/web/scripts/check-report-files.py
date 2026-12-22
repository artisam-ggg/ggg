"""Month 2 #447: open the generated tournament report files the way a reader would.

Independent of the TypeScript renderer: pypdf extracts the PDF's visible text
and openpyxl opens the workbook, as Excel/LibreOffice would. For each sample
pair it checks that

  - the PDF opens, every page is A4 and has extractable text and a footer;
  - the workbook opens, every data sheet has a header, column widths and a
    frozen header row, and no cell holds a formula or a number;
  - the snapshot time, record counts and confirmed totals printed in the PDF
    equal the workbook's Summary sheet (parity);
  - long identifiers (64-character hashes, 56-character addresses) appear
    whole in both files;
  - no workbook cell starts with a formula trigger unless escaped.

Usage (after `pnpm --filter web report:samples`):
  python apps/web/scripts/check-report-files.py docs/month-2/samples
Requires: pip install pypdf openpyxl
"""

import re
import sys
import warnings
from pathlib import Path

from openpyxl import load_workbook
from pypdf import PdfReader

FACT_LABELS = [
    "Testnet snapshot (UTC)",
    "Confirmed participants",
    "Pending joins (not counted)",
    "Results",
    "Payouts",
    "Funding records",
    "Refunds",
    "Ledger events",
    "Transaction references",
    "Lifecycle notices",
    "Entry fee",
    "Entry fees collected",
    "Sponsorship funded",
    "Sponsorship returned",
    "Paid out",
    "Refunded",
    "Prize pool (confirmed)",
]
TRIGGER = re.compile(r"^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]")
PLAIN_NUMBER = re.compile(r"^[+-]?\d[\d ().-]*$")
# write-excel-file omits a default cell style; openpyxl warns about it (with a
# local install path) but opens the file correctly. Keep the output path-free.
warnings.filterwarnings("ignore", message="Workbook contains no default style")

LONG_ID = re.compile(r"\b(?:[0-9a-f]{64}|[GC][A-Z2-7]{55})\b")
A4 = (595, 842)


def check_pair(pdf_path: Path, xlsx_path: Path) -> list[str]:
    failures: list[str] = []
    out = lambda ok, message: (print(f"  {'PASS' if ok else 'FAIL'}  {message}"),
                               None if ok else failures.append(message))

    # ---- PDF ----
    reader = PdfReader(pdf_path)
    pages = [page.extract_text() or "" for page in reader.pages]
    sizes = {(round(float(p.mediabox.width)), round(float(p.mediabox.height))) for p in reader.pages}
    out(sizes == {A4}, f"PDF opens: {len(pages)} A4 page(s)")
    out(all(text.strip() for text in pages), "PDF: every page has extractable text")
    out(all(f"GGG | {i + 1} / {len(pages)}" in text for i, text in enumerate(pages)),
        "PDF: every page has its page footer")
    out((reader.metadata or {}).get("/Title") == "GGG tournament report", "PDF: title metadata")
    pdf_text = "\n".join(pages)
    pdf_facts = {}
    for line in pdf_text.splitlines():
        for label in FACT_LABELS:
            if line.startswith(f"{label}: ") and label not in pdf_facts:
                pdf_facts[label] = line[len(label) + 2:].strip()

    # ---- XLSX ----
    workbook = load_workbook(xlsx_path)
    names = workbook.sheetnames
    out(names[-1] == "Summary" and len(names) == 9, f"Workbook opens: {', '.join(names)}")
    formulas, numbers, unescaped = [], [], []
    for sheet in workbook.worksheets:
        for row in sheet.iter_rows():
            for cell in row:
                if cell.value is None:
                    continue
                if cell.data_type == "f":
                    formulas.append(f"{sheet.title}!{cell.coordinate}")
                if isinstance(cell.value, (int, float)):
                    numbers.append(f"{sheet.title}!{cell.coordinate}")
                text = str(cell.value)
                if TRIGGER.match(text) and not PLAIN_NUMBER.match(text):
                    unescaped.append(f"{sheet.title}!{cell.coordinate}={text!r}")
    out(not formulas, "Workbook: no formula cells")
    out(not numbers, "Workbook: every value is text (no number conversion)")
    out(not unescaped, "Workbook: formula-looking text is escaped with a leading apostrophe")
    for sheet in workbook.worksheets[:-1]:
        header = [cell.value for cell in sheet[1]]
        widths = [sheet.column_dimensions[c.column_letter].width for c in sheet[1]]
        usable = all(header) and all(w and w >= 8 for w in widths) and sheet.freeze_panes == "A2"
        out(usable, f"Workbook: {sheet.title}: {sheet.max_row - 1} row(s), header, widths, frozen header")
    summary = {
        str(row[0].value): str(row[1].value)
        for row in workbook["Summary"].iter_rows(min_row=2)
        if row[0].value is not None and len(row) > 1 and row[1].value is not None
    }

    # ---- Parity ----
    for label in FACT_LABELS:
        out(pdf_facts.get(label) == summary.get(label) and label in summary,
            f"Parity: {label}: {summary.get(label)!s}")
    counts = {
        "Confirmed participants": "Participants",
        "Results": "Results",
        "Payouts": "Payouts",
        "Funding records": "Funding",
        "Refunds": "Refunds",
        "Ledger events": "Ledger events",
        "Transaction references": "Transactions",
        "Lifecycle notices": "Notices",
    }
    for label, sheet in counts.items():
        expected = int(summary.get(label, "-1"))
        rows = workbook[sheet].max_row - 1
        out(rows == max(1, expected), f"Count: {sheet} sheet rows match '{label}' ({expected})")

    # ---- Long identifiers ----
    xlsx_ids = {
        match
        for sheet in workbook.worksheets
        for row in sheet.iter_rows(values_only=True)
        for value in row
        if isinstance(value, str)
        for match in LONG_ID.findall(value)
    }
    pdf_ids = set(LONG_ID.findall(pdf_text))
    missing = sorted(xlsx_ids - pdf_ids)
    out(xlsx_ids and not missing,
        f"Identifiers: {len(xlsx_ids)} distinct 64-char hashes / 56-char addresses intact in both files")
    return failures


def main() -> int:
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/month-2/samples")
    failures = 0
    pdfs = sorted(folder.glob("d4-tournament-report-*.pdf"))
    if not pdfs:
        print(f"No d4-tournament-report-*.pdf in {folder}")
        return 1
    for pdf in pdfs:
        print(f"\n{pdf.name} + {pdf.with_suffix('.xlsx').name}")
        failures += len(check_pair(pdf, pdf.with_suffix(".xlsx")))
    print(f"\n{'All checks passed' if not failures else f'{failures} check(s) failed'}"
          f" for {len(pdfs)} report pair(s).")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
