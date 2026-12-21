// A signup code is never sent to a Gmail that already has an account (real Postgres and Redis).
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const sendVerificationEmail = vi.hoisted(() => vi.fn());
vi.mock("./verification-email", () => ({ sendVerificationEmail }));
vi.mock("./gmail-mailbox", () => ({ checkGmailMailbox: async () => "exists" }));

import { prisma } from "@/lib/db";
import { redis } from "@/lib/redis";
import { requestEmailVerification } from "./email-verification";

const USERNAME = `it_usedgmail_${Date.now()}`;
const MAILBOX = `usedgmail${Date.now()}`;
const where = { email: { contains: MAILBOX.slice(4) } };

beforeAll(async () => {
  await prisma.user.create({
    data: { username: USERNAME, passwordHash: "x", email: `${MAILBOX}@gmail.com` },
  });
});
beforeEach(async () => {
  sendVerificationEmail.mockReset();
  await redis.flushdb();
});
afterAll(async () => {
  await prisma.emailVerification.deleteMany({ where });
  await prisma.user.deleteMany({ where: { username: USERNAME } });
  await redis.quit();
  await prisma.$disconnect();
});

it.each([
  ["the same address", `${MAILBOX}@gmail.com`],
  ["a dot and +tag variant of the same inbox", `used.${MAILBOX.slice(4)}+cup@gmail.com`],
])("sends no signup code to %s as an existing account", async (_label, email) => {
  await expect(requestEmailVerification({ purpose: "signup", email })).rejects.toMatchObject({
    code: "EMAIL_ALREADY_REGISTERED",
    status: 409,
  });
  expect(sendVerificationEmail).not.toHaveBeenCalled();
  expect(await prisma.emailVerification.count({ where: { email } })).toBe(0);
});

it("still sends a signup code to a Gmail without an account", async () => {
  const email = `new${MAILBOX}@gmail.com`;
  await requestEmailVerification({ purpose: "signup", email });
  expect(sendVerificationEmail).toHaveBeenCalledOnce();
  expect(await prisma.emailVerification.count({ where: { email } })).toBe(1);
});
