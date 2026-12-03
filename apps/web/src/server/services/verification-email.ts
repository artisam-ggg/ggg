import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import { deliverEmail } from "./email-delivery";

export function gmailTransport() {
  if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD)
    throw new Error("Email delivery is not configured");
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

export async function sendVerificationEmail(
  email: string,
  code: string,
  purpose: "join" | "signup",
) {
  const transport = gmailTransport();
  await deliverEmail({
    kind: "VERIFICATION",
    recipient: email,
    send: () =>
      transport.sendMail({
        from: { name: "Good Game Guild", address: env.GMAIL_USER! },
        to: email,
        subject: "Your Good Game Guild verification code",
        text: `Your verification code is ${code}.\n\nUse it to ${purpose === "join" ? "continue your tournament registration" : "create your Good Game Guild account"}. It expires in 10 minutes.\n\nIf you did not request this code, you can ignore this email. Never share this code with anyone.`,
      }),
  });
}
