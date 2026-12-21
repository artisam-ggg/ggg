import { z } from "zod";
import { createGmailTransport } from "web/src/server/services/gmail-transport";
import {
  parseNoticeAllowlist,
  type NoticeAllowlist,
} from "web/src/server/services/lifecycle-notice-content";
import {
  sendDueLifecycleNotices,
  type SendSummary,
} from "web/src/server/services/lifecycle-notice-sender";
import { prisma } from "./db";

/**
 * Sends queued lifecycle notices from the worker (#444, #445), in a loop of its
 * own next to ledger polling. Slow, failing or misconfigured email can never
 * delay or stop reconciliation: settings are read separately from the worker's
 * required env, and nothing here throws out of the loop.
 */

const noticeEnvSchema = z.object({
  APP_URL: z.string().url(),
  STELLAR_NETWORK: z.enum(["testnet", "public"]),
  GMAIL_USER: z.string().email(),
  GMAIL_APP_PASSWORD: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .pipe(z.string().regex(/^[a-z]{16}$/)),
  NOTICE_INTERVAL_MS: z.coerce.number().int().positive().default(15_000),
});

export interface NoticeConfig {
  appUrl: string;
  network: string;
  user: string;
  pass: string;
  allowlist: NoticeAllowlist;
  intervalMs: number;
}

export function readNoticeConfig(
  source: Record<string, string | undefined>,
): NoticeConfig | { disabled: string } {
  const allowlist = parseNoticeAllowlist(source.NOTICE_ALLOWLIST);
  if (allowlist !== "all" && allowlist.size === 0) return { disabled: "NOTICE_ALLOWLIST is empty" };
  const parsed = noticeEnvSchema.safeParse(source);
  if (!parsed.success) {
    const names = new Set(parsed.error.issues.map((issue) => issue.path.join(".")));
    return { disabled: `check ${[...names].join(", ")}` };
  }
  return {
    appUrl: parsed.data.APP_URL,
    network: parsed.data.STELLAR_NETWORK,
    user: parsed.data.GMAIL_USER,
    pass: parsed.data.GMAIL_APP_PASSWORD,
    allowlist,
    intervalMs: parsed.data.NOTICE_INTERVAL_MS,
  };
}

export async function runNoticeLoop(options: {
  running: () => boolean;
  send: () => Promise<SendSummary>;
  intervalMs: number;
  log?: (message: string) => void;
}): Promise<void> {
  const log = options.log ?? console.log;
  while (options.running()) {
    try {
      const { sent, retrying, failed, skipped } = await options.send();
      if (sent + retrying + failed + skipped > 0)
        log(
          `[notices] ${sent} sent, ${retrying} to retry, ${failed} need review, ${skipped} skipped`,
        );
    } catch {
      // The error may contain an address, so only the fact is logged.
      log("[notices] send run failed; trying again on the next run");
    }
    await new Promise((resolve) => setTimeout(resolve, options.intervalMs));
  }
}

export async function startNotices(running: () => boolean): Promise<void> {
  const config = readNoticeConfig(process.env);
  if ("disabled" in config) {
    console.log(`[notices] sending is off: ${config.disabled}`);
    return;
  }
  const { user, pass, intervalMs, ...delivery } = config;
  const transport = createGmailTransport({ user, pass });
  await runNoticeLoop({
    running,
    intervalMs,
    send: () =>
      sendDueLifecycleNotices({
        db: prisma,
        ...delivery,
        mailer: (message) =>
          transport.sendMail({ from: { name: "Good Game Guild", address: user }, ...message }),
      }),
  });
  transport.close();
}
