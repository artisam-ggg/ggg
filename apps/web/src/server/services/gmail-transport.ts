import nodemailer from "nodemailer";

/** Authenticated TLS Gmail sender. Takes credentials so the subscriber can share it. */
export const createGmailTransport = (auth: { user: string; pass: string }) =>
  nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
