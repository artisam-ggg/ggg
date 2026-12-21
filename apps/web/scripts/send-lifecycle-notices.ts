import "dotenv/config";
import { env } from "../src/lib/env";
import { prisma } from "../src/lib/db";
import { gmailTransport } from "../src/server/services/verification-email";
import { parseNoticeAllowlist } from "../src/server/services/lifecycle-notice-content";
import { sendDueLifecycleNotices } from "../src/server/services/lifecycle-notice-sender";

// One manual send run. The subscriber sends due notices continuously (#445);
// both can run at once, because each notice is claimed before it is sent.
//   NOTICE_ALLOWLIST=a@gmail.com,b@gmail.com pnpm --filter web notices:send
const allowlist = parseNoticeAllowlist(env.NOTICE_ALLOWLIST);
let transport: ReturnType<typeof gmailTransport> | undefined;
try {
  if (allowlist !== "all" && allowlist.size === 0) {
    console.log("NOTICE_ALLOWLIST is empty: no notice was sent.");
  } else {
    transport = gmailTransport();
    const mailer = transport;
    const result = await sendDueLifecycleNotices({
      db: prisma,
      appUrl: env.APP_URL,
      network: env.STELLAR_NETWORK,
      allowlist,
      mailer: (message) =>
        mailer.sendMail({
          from: { name: "Good Game Guild", address: env.GMAIL_USER! },
          ...message,
        }),
    });
    console.log(
      `Lifecycle notices: ${result.sent} sent, ${result.retrying} to retry, ${result.failed} need review (/admin/notices), ${result.skipped} skipped (recipient not verified).`,
    );
    if (result.failed || result.retrying) process.exitCode = 1;
  }
} catch {
  console.error(
    "Lifecycle notice send failed. Check GMAIL_USER, GMAIL_APP_PASSWORD and DATABASE_URL.",
  );
  process.exitCode = 1;
} finally {
  transport?.close();
  await prisma.$disconnect();
}
