import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  createTournamentReportPdf,
  createTournamentReportXlsx,
} from "../src/server/reports/tournament-report";
import { SAMPLE_TOURNAMENT_REPORT } from "../src/server/reports/sample-tournament-report";
import { renderLifecycleNotice } from "../src/server/services/lifecycle-notice-content";

// Month 2 #443: write the D3 sample report files and a notice preview from the
// synthetic Testnet-shaped fixture. No database, network or email is used.
//   pnpm --filter web report:samples
const out = path.resolve(process.cwd(), "../../docs/month-2/samples");
await mkdir(out, { recursive: true });
const report = SAMPLE_TOURNAMENT_REPORT;
await writeFile(
  path.join(out, "d3-tournament-report-sample.pdf"),
  await createTournamentReportPdf(report),
);
await writeFile(
  path.join(out, "d3-tournament-report-sample.xlsx"),
  await createTournamentReportXlsx(report),
);
const notice = renderLifecycleNotice({
  eventType: "REGISTERED",
  recipientRole: "PLAYER",
  tournament: { id: report.tournament.id, name: report.tournament.name },
  txHash: report.participants[0]!.joinTxHash,
  appUrl: "https://<testnet-app-url>",
  network: "testnet",
});
await writeFile(
  path.join(out, "d3-notice-sample.txt"),
  `To: <redacted controlled inbox>\nSubject: ${notice.subject}\n\n${notice.text}\n`,
);
console.log(`Wrote D3 samples to ${out}`);
