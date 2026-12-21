import { connect } from "node:net";

/** `unknown` means Gmail gave no clear answer; callers must not treat it as missing. */
export type MailboxStatus = "exists" | "missing" | "unknown";

/** Gmail's "no such user" (5.1.1), or "account is disabled/inactive" (5.2.1). */
function isMissing(reply: string): boolean {
  if (!reply.startsWith("550")) return false;
  return (
    /\b5\.1\.1\b/.test(reply) || (/\b5\.2\.1\b/.test(reply) && /disabled|inactive/i.test(reply))
  );
}

/**
 * Asks Gmail's public mail server whether it would accept mail for an address,
 * then hangs up before any message is sent. Gmail answers `550 5.1.1` for an
 * address that does not exist. Its authenticated sending server accepts every
 * address and only bounces later, so it cannot answer this.
 *
 * Every other outcome (outbound port 25 blocked, timeout, policy or rate
 * reply) is `unknown`. The emailed code remains the proof of inbox access.
 */
export function checkGmailMailbox(
  email: string,
  {
    host = "gmail-smtp-in.l.google.com",
    port = 25,
    timeoutMs = 4_000,
  }: { host?: string; port?: number; timeoutMs?: number } = {},
): Promise<MailboxStatus> {
  if (!/^[^\s<>]+@gmail\.com$/.test(email)) return Promise.resolve("unknown");
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    let done = false;
    const finish = (status: MailboxStatus) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      // Never log the address, only that the check could not decide.
      if (status === "unknown") console.warn("Gmail mailbox check was inconclusive");
      socket.destroy();
      resolve(status);
    };
    const timer = setTimeout(() => finish("unknown"), timeoutMs);
    const commands = ["EHLO localhost", "MAIL FROM:<>", `RCPT TO:<${email}>`];
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("error", () => finish("unknown"));
    socket.on("close", () => finish("unknown"));
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      // A reply ends with a line whose code is followed by a space, not a dash.
      if (!/(?:^|\n)\d{3}(?: [^\n]*)?\r?\n$/.test(buffer)) return;
      const reply = buffer;
      buffer = "";
      const next = commands.shift();
      if (next && reply.startsWith("2")) socket.write(`${next}\r\n`);
      else if (next) finish("unknown");
      else if (reply.startsWith("250")) finish("exists");
      else finish(isMissing(reply) ? "missing" : "unknown");
    });
  });
}
