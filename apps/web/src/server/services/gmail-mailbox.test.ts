// @vitest-environment node
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { checkGmailMailbox } from "./gmail-mailbox";

let server: Server | undefined;
const sockets = new Set<Socket>();

/** A local SMTP server that answers RCPT TO with `rcptReply`. Records commands. */
async function smtp(rcptReply: string, options: { greeting?: string } = {}) {
  const commands: string[] = [];
  server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    if (options.greeting !== "") socket.write(options.greeting ?? "220 mx.test ESMTP\r\n");
    socket.on("data", (chunk) => {
      const command = String(chunk).trim();
      commands.push(command);
      if (command.startsWith("EHLO")) socket.write("250-mx.test\r\n250-PIPELINING\r\n250 SIZE\r\n");
      else if (command.startsWith("MAIL")) socket.write("250 2.1.0 OK\r\n");
      else if (command.startsWith("RCPT")) socket.write(rcptReply);
      else socket.write("221 bye\r\n");
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { commands, target: { host: "127.0.0.1", port, timeoutMs: 300 } };
}

afterEach(async () => {
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  if (server?.listening) await new Promise((resolve) => server!.close(resolve));
  server = undefined;
});

describe("checkGmailMailbox", () => {
  it("reports an accepted recipient as existing, without sending a message", async () => {
    const { commands, target } = await smtp("250 2.1.5 OK\r\n");
    await expect(checkGmailMailbox("player@gmail.com", target)).resolves.toBe("exists");
    expect(commands).toContain("RCPT TO:<player@gmail.com>");
    expect(commands.some((command) => command.startsWith("DATA"))).toBe(false);
  });

  it("reports Gmail's multi-line 'does not exist' reply as missing", async () => {
    const { target } = await smtp(
      "550-5.1.1 The email account that you tried to reach does not exist. Please try\r\n" +
        "550-5.1.1 double-checking the recipient's email address\r\n" +
        "550 5.1.1  https://support.google.com/mail/?p=NoSuchUser x - gsmtp\r\n",
    );
    await expect(checkGmailMailbox("nobody@gmail.com", target)).resolves.toBe("missing");
  });

  it("reports a disabled account as missing", async () => {
    const { target } = await smtp(
      "550 5.2.1 The email account that you tried to reach is disabled. - gsmtp\r\n",
    );
    await expect(checkGmailMailbox("disabled@gmail.com", target)).resolves.toBe("missing");
  });

  it.each([
    [
      "a policy block of this server",
      "550-5.7.1 Our system has detected unusual mail\r\n550 5.7.1 blocked\r\n",
    ],
    ["a busy mailbox", "550 5.2.1 The user is receiving mail at a rate that prevents delivery\r\n"],
    ["a full mailbox", "452 4.2.2 The recipient's inbox is out of storage space\r\n"],
    ["a temporary failure", "451 4.3.0 Mail server temporarily rejected message\r\n"],
  ])("is undecided on %s, never 'missing'", async (_name, reply) => {
    const { target } = await smtp(reply);
    await expect(checkGmailMailbox("player@gmail.com", target)).resolves.toBe("unknown");
  });

  it("is undecided when the server refuses the connection or never answers", async () => {
    const silent = await smtp("250 OK\r\n", { greeting: "" });
    await expect(checkGmailMailbox("player@gmail.com", silent.target)).resolves.toBe("unknown");
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server!.close(resolve));
    await expect(checkGmailMailbox("player@gmail.com", silent.target)).resolves.toBe("unknown");
  });

  it("never writes an address that could inject SMTP commands", async () => {
    const { commands, target } = await smtp("250 OK\r\n");
    await expect(checkGmailMailbox("a@gmail.com>\r\nDATA\r\n<b@gmail.com", target)).resolves.toBe(
      "unknown",
    );
    expect(commands).toEqual([]);
  });
});
