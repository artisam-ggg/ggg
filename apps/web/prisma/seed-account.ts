import type { PrismaClient } from "../src/generated/prisma/client";
import { Role } from "../src/generated/prisma/enums";
import { credentialsSchema } from "../src/lib/auth-schemas";
import { hashPassword, verifyPassword } from "../src/lib/password";

export class SeedCredentialsError extends Error {}

/** The configured deployment credentials are the source of truth for this account. */
export async function syncConfiguredAccount(
  database: PrismaClient,
  input: unknown,
  revokeSessions: (userId: string) => Promise<void>,
): Promise<{ created: boolean; updated: boolean }> {
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) {
    throw new SeedCredentialsError(
      "Invalid ADMIN_USERNAME/ADMIN_PASSWORD: " +
        parsed.error.issues.map((issue) => issue.message).join("; "),
    );
  }
  const { username, password } = parsed.data;

  // Revocation is inside the transaction: a cache failure rolls the credential
  // change back, so a later deployment can retry it safely.
  return database.$transaction(
    async (tx) => {
      const existing = await tx.user.findUnique({
        where: { username },
        select: { id: true, role: true, passwordHash: true },
      });
      const passwordMatches = existing
        ? await verifyPassword(existing.passwordHash, password)
        : false;
      if (existing?.role === Role.ADMIN && passwordMatches) {
        return { created: false, updated: false };
      }
      const passwordHash =
        passwordMatches && existing ? existing.passwordHash : await hashPassword(password);
      const account = await tx.user.upsert({
        where: { username },
        update: { role: Role.ADMIN, passwordHash },
        create: { username, passwordHash, role: Role.ADMIN },
        select: { id: true },
      });
      if (existing) await revokeSessions(account.id);
      return { created: !existing, updated: Boolean(existing) };
    },
    { maxWait: 10_000, timeout: 15_000 },
  );
}
