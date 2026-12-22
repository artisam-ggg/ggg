import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  createTournamentReportPdf,
  createTournamentReportXlsx,
} from "../src/server/reports/tournament-report";
import {
  SAMPLE_CANCELLED_TOURNAMENT_REPORT,
  SAMPLE_EMPTY_TOURNAMENT_REPORT,
  SAMPLE_TOURNAMENT_REPORT,
} from "../src/server/reports/sample-tournament-report";
import { renderLifecycleNotice } from "../src/server/services/lifecycle-notice-content";

// Month 2 #443/#446/#447: write the sample report files and notice previews
// from the synthetic Testnet-shaped fixtures. No database, network or email.
//   pnpm --filter web report:samples
// The D3 report samples (#443) are kept as delivered; D4 adds populated,
// cancelled-with-refunds and empty reports in both formats.
const out = path.resolve(process.cwd(), "../../docs/month-2/samples");
await mkdir(out, { recursive: true });
const report = SAMPLE_TOURNAMENT_REPORT;
for (const [name, sample] of [
  ["populated", SAMPLE_TOURNAMENT_REPORT],
  ["cancelled", SAMPLE_CANCELLED_TOURNAMENT_REPORT],
  ["empty", SAMPLE_EMPTY_TOURNAMENT_REPORT],
] as const) {
  await writeFile(
    path.join(out, `d4-tournament-report-${name}.pdf`),
    await createTournamentReportPdf(sample),
  );
  await writeFile(
    path.join(out, `d4-tournament-report-${name}.xlsx`),
    await createTournamentReportXlsx(sample),
  );
}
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
