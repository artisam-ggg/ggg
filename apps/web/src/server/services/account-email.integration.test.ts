// Gmail-aware "already used" checks against a real Postgres: Gmail ignores
// dots, +tags and case, so those variants are the same inbox.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { gmailAccountExists } from "./account-email";

const PREFIX = `it_acctmail_${Date.now()}_`;
const MAILBOX = `acctmail${Date.now()}`;
let ownerId = "";

beforeAll(async () => {
  ownerId = (
    await prisma.user.create({
      data: {
        username: `${PREFIX}owner`,
        passwordHash: "x",
        email: `${MAILBOX}@gmail.com`,
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    })
  ).id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
  await prisma.$disconnect();
});

describe("gmailAccountExists", () => {
  it.each([
    `${MAILBOX}@gmail.com`,
    `${MAILBOX.slice(0, 4)}.${MAILBOX.slice(4)}@gmail.com`,
    `${MAILBOX}+cup@gmail.com`,
    `  ${MAILBOX.toUpperCase()}@GMAIL.COM `,
  ])("finds the existing account for %s", async (email) => {
    expect(await gmailAccountExists(email)).toBe(true);
  });

  it("does not match a different mailbox", async () => {
    expect(await gmailAccountExists(`${MAILBOX}x@gmail.com`)).toBe(false);
  });

  it("ignores the account itself when it changes its own address", async () => {
    expect(await gmailAccountExists(`${MAILBOX}@gmail.com`, { excludeUserId: ownerId })).toBe(
      false,
    );
  });
});
