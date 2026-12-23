// Fails on any high or critical advisory in `npm audit --json` output (stdin),
// except the ones listed here. Used by CI on the packed escrow SDK.
//
// GHSA-6746-99mh-37fc: axios <1.21.0. Every current @stellar/stellar-sdk pins
// axios 1.20.0, so there is no upgrade to take. Remove this entry once a
// release uses axios 1.21.0 or later, and update the SDK to it.
const EXCEPTIONS = new Set(["GHSA-6746-99mh-37fc"]);

let input = "";
for await (const chunk of process.stdin) input += chunk;

const report = JSON.parse(input);
if (!report.vulnerabilities || !report.metadata?.vulnerabilities) {
  console.error("npm audit did not return a report:", input);
  process.exit(1);
}

const advisories = new Map();
for (const { via } of Object.values(report.vulnerabilities)) {
  for (const item of via) {
    if (typeof item === "object" && ["high", "critical"].includes(item.severity)) {
      advisories.set(item.url.split("/").pop(), item);
    }
  }
}

const { high, critical } = report.metadata.vulnerabilities;
if (high + critical > 0 && advisories.size === 0) {
  console.error("npm audit counts high findings but lists no advisory:", input);
  process.exit(1);
}

for (const id of EXCEPTIONS) {
  if (!advisories.has(id)) console.log(`::warning::${id} no longer applies. Remove its exception.`);
}
for (const [id, { name, title, url }] of advisories) {
  const excepted = EXCEPTIONS.has(id);
  console.log(
    `${excepted ? "::warning::Temporary exception" : "::error::Blocked"}: ${name}: ${title} ${url}`,
  );
  if (!excepted) process.exitCode = 1;
}
