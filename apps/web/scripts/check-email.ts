import "dotenv/config";
import { gmailTransport } from "../src/server/services/verification-email";

// Authenticate only: no recipient, code, or message is created or sent.
let transport: ReturnType<typeof gmailTransport> | undefined;
try {
  transport = gmailTransport();
  await transport.verify();
  console.log("Gmail SMTP authentication succeeded. No email was sent.");
} catch {
  console.error(
    "Gmail SMTP check failed. Check GMAIL_USER, its GMAIL_APP_PASSWORD, and outbound SMTP access. Railway requires Pro or above for SMTP.",
  );
  process.exitCode = 1;
} finally {
  transport?.close();
}
