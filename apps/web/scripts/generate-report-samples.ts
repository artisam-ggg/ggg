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
const shared = {
  tournament: report.tournament,
  txHash: report.participants[0]!.joinTxHash,
  appUrl: "https://<testnet-app-url>",
  network: "testnet",
};
const notice = renderLifecycleNotice({
  ...shared,
  eventType: "REGISTERED",
  recipientRole: "PLAYER",
});
await writeFile(
  path.join(out, "d3-notice-sample.txt"),
  `To: <redacted controlled inbox>\nSubject: ${notice.subject}\n\n${notice.text}\n`,
);
// Month 2 #444: wording of every supported notice type.
const samples = (
  [
    ["Player · registration confirmed", "REGISTERED", "PLAYER", false],
    ["Organizer · registration confirmed", "REGISTERED", "ORGANIZER", false],
    ["Player · cancelled, refund available", "CANCELLED", "PLAYER", false],
    ["Organizer · cancelled", "CANCELLED", "ORGANIZER", false],
    ["Player · refund confirmed", "REFUND_CLAIMED", "PLAYER", false],
    ["Winner · results and payout", "FINALIZED", "PLAYER", true],
    ["Other participant · results", "FINALIZED", "PLAYER", false],
    ["Organizer · results", "FINALIZED", "ORGANIZER", false],
    ["Organizer · sponsorship confirmed", "PRIZE_FUNDED", "ORGANIZER", false],
    ["Organizer · sponsorship returned", "SPONSOR_REFUNDED", "ORGANIZER", false],
  ] as const
).map(([title, eventType, recipientRole, isWinner]) => {
  const { subject, text } = renderLifecycleNotice({
    ...shared,
    eventType,
    recipientRole,
    isWinner,
  });
  return `=== ${title} ===\nTo: <redacted controlled inbox>\nSubject: ${subject}\n\n${text}\n`;
});
await writeFile(path.join(out, "d4-notice-samples.txt"), samples.join("\n"));
console.log(`Wrote samples to ${out}`);
