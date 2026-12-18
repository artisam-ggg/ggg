import "dotenv/config";
import { env } from "../src/lib/env";
import { prisma } from "../src/lib/db";
import { gmailTransport } from "../src/server/services/verification-email";
import {
  parseNoticeAllowlist,
  sendPendingLifecycleNotices,
} from "../src/server/services/lifecycle-notice-sender";

// Month 2 #443: send queued lifecycle notices to controlled inboxes only.
//   NOTICE_ALLOWLIST=a@gmail.com,b@gmail.com pnpm --filter web notices:send
// Recipients outside NOTICE_ALLOWLIST are left PENDING and never emailed.
const allowlist = parseNoticeAllowlist(env.NOTICE_ALLOWLIST);
let transport: ReturnType<typeof gmailTransport> | undefined;
try {
  if (allowlist.size === 0) {
    console.log("NOTICE_ALLOWLIST is empty: no notice was sent.");
  } else {
    transport = gmailTransport();
    const mailer = transport;
    const result = await sendPendingLifecycleNotices({
      allowlist,
      mailer: (message) =>
        mailer.sendMail({
          from: { name: "Good Game Guild", address: env.GMAIL_USER! },
          ...message,
        }),
    });
    console.log(
      `Lifecycle notices: ${result.sent} sent, ${result.failed} failed, ${result.skipped} left pending (not allowlisted).`,
    );
    if (result.failed) process.exitCode = 1;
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
