// Database fixtures for integration/E2E tests only. No HTTP route imports this module.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { prisma } from "../lib/db";

const challengeIds = new Set<string>();
export async function verifiedEmailFixture(
  context = "signup",
  email = `ggg.test.${randomBytes(12).toString("hex")}@gmail.com`,
) {
  const id = randomUUID();
  const token = randomBytes(32).toString("hex");
  await prisma.emailVerification.create({
    data: {
      id,
      email: email.trim().toLowerCase(),
      context,
      codeHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      tokenHash: createHash("sha256").update(token).digest("hex"),
      verifiedAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    },
  });
  challengeIds.add(id);
  return { email: email.trim().toLowerCase(), emailVerificationToken: token };
}
export async function cleanupVerifiedEmailFixtures() {
  if (!challengeIds.size) return;
  await prisma.emailVerification.deleteMany({ where: { id: { in: [...challengeIds] } } });
  challengeIds.clear();
}
