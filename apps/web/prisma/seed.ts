import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { syncConfiguredAccount, SeedCredentialsError } from "./seed-account";
import { revokeAllForUser } from "../src/lib/session-store";
import { redis } from "../src/lib/redis";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL must be set to seed the database");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main(): Promise<void> {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) {
    throw new Error("ADMIN_USERNAME and ADMIN_PASSWORD must be set to seed the admin user");
  }

  const result = await syncConfiguredAccount(prisma, { username, password }, revokeAllForUser);
  console.log(
    result.created
      ? "Configured account created."
      : result.updated
        ? "Configured credentials synchronized; previous sessions revoked."
        : "Configured credentials already synchronized.",
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  })
  .catch(async (e) => {
    console.error(
      e instanceof SeedCredentialsError
        ? e.message
        : "Credential setup failed. Check database/cache connectivity and deployment variables.",
    );
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(1);
  });
