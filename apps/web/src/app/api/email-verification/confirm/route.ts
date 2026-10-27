import { emailVerificationHandler } from "@/server/services/email-verification-http";
export const runtime = "nodejs";
export const POST = emailVerificationHandler("confirm");
