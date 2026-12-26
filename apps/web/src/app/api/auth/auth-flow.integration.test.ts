import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { redis } from "@/lib/redis";
import { RATE_LIMITS } from "@/lib/rate-limit-policies";
import { authorizeCredentials } from "@/lib/auth";
import { createSession, isSessionValid, revokeSession, newSessionId } from "@/lib/session-store";
import { POST as registerPost } from "@/app/api/auth/register/route";

import { verifiedEmailFixture, cleanupVerifiedEmailFixtures } from "@/test-helpers/verified-email";

const INTEGRATION_USER_PREFIX = "it_user_";

function makeUniqueUser(): string {
  return `${INTEGRATION_USER_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function buildRegisterRequest(
  body: unknown,
  opts?: { origin?: string; host?: string; xForwardedFor?: string },
): Promise<Request> {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  if (opts?.origin) headers.set("origin", opts.origin);
  if (opts?.host) headers.set("host", opts.host);
  if (opts?.xForwardedFor) headers.set("x-forwarded-for", opts.xForwardedFor);
  return new Request("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers,
    body: JSON.stringify({ ...(body as object), ...(await verifiedEmailFixture()) }),
  });
}

describe("auth-flow integration", () => {
  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { username: { startsWith: INTEGRATION_USER_PREFIX } } });
  });

  beforeEach(async () => {
    await redis.flushdb();
  });

  afterAll(async () => {
    await cleanupVerifiedEmailFixtures();
    await prisma.user.deleteMany({ where: { username: { startsWith: INTEGRATION_USER_PREFIX } } });
    await redis.flushdb();
    await redis.quit();
    await prisma.$disconnect();
  });

  it("register persists an ORGANIZER in Postgres with argon2id hash", async () => {
    const username = makeUniqueUser();
    const password = "SecureP@ssw0rd123";
    const req = await buildRegisterRequest(
      { username, password },
      { origin: "http://localhost:3000", host: "localhost:3000" },
    );
    const res = await registerPost(req);
    expect(res.status).toBe(201);
    const json = (await res.json()) as { ok: true; data: { id: string; username: string } };
    expect(json.ok).toBe(true);
    expect(json.data.username).toBe(username);

    const user = await prisma.user.findUnique({ where: { username } });
    expect(user).not.toBeNull();
    expect(user!.role).toBe("ORGANIZER");
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("authorizeCredentials accepts correct password and rejects wrong password and non-existent user", async () => {
    const username = makeUniqueUser();
    const password = "CorrectHorseBatteryStaple!1";
    const req = await buildRegisterRequest(
      { username, password },
      { origin: "http://localhost:3000", host: "localhost:3000" },
    );
    await registerPost(req);

    const ok = await authorizeCredentials({ username, password });
    expect(ok).not.toBeNull();
    expect(ok!.username).toBe(username);
    expect(ok!.role).toBe("ORGANIZER");

    const wrong = await authorizeCredentials({ username, password: "wrongpassword123" });
    expect(wrong).toBeNull();

    const missing = await authorizeCredentials({
      username: "definitely_not_a_real_user_12345",
      password: "irrelevant",
    });
    expect(missing).toBeNull();
  });

  it("session create / revoke / isValid works against Redis", async () => {
    const userId = "user-123";
    const sid = newSessionId();

    expect(await isSessionValid(userId, sid)).toBe(false);

    await createSession(userId, sid, 60);
    expect(await isSessionValid(userId, sid)).toBe(true);

    await revokeSession(userId, sid);
    expect(await isSessionValid(userId, sid)).toBe(false);
  });

  it("duplicate username returns 409 USERNAME_TAKEN", async () => {
    const username = makeUniqueUser();
    const password = "SecureP@ssw0rd123";
    const req1 = await buildRegisterRequest(
      { username, password },
      { origin: "http://localhost:3000", host: "localhost:3000" },
    );
    const res1 = await registerPost(req1);
    expect(res1.status).toBe(201);

    const req2 = await buildRegisterRequest(
      { username, password: "DifferentP@ssw0rd123" },
      { origin: "http://localhost:3000", host: "localhost:3000" },
    );
    const res2 = await registerPost(req2);
    expect(res2.status).toBe(409);
    const json = (await res2.json()) as { ok: false; error: { code: string; message: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("USERNAME_TAKEN");
    expect(json.error.message).toBe("That username is already taken. Choose a different username.");
  });

  it("a verified Gmail already on an account (even as a dot/+tag variant) returns 409 EMAIL_ALREADY_REGISTERED", async () => {
    const mailbox = `dupmail${Date.now()}`;
    const first = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify({
        username: makeUniqueUser(),
        password: "SecureP@ssw0rd123",
        ...(await verifiedEmailFixture("signup", `${mailbox}@gmail.com`)),
      }),
    });
    expect((await registerPost(first)).status).toBe(201);

    const variant = `${mailbox.slice(0, 3)}.${mailbox.slice(3)}+again@gmail.com`;
    const second = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify({
        username: makeUniqueUser(),
        password: "SecureP@ssw0rd123",
        ...(await verifiedEmailFixture("signup", variant)),
      }),
    });
    const res = await registerPost(second);
    expect(res.status).toBe(409);
    const json = (await res.json()) as { error: { code: string; message: string } };
    expect(json.error.code).toBe("EMAIL_ALREADY_REGISTERED");
    expect(json.error.message).toMatch(/already used by another account/);
  });

  it("per-IP rate limit blocks after repeated attempts", async () => {
    const ip = `192.168.1.${Math.floor(Math.random() * 255)}`;
    const username = makeUniqueUser();
    const password = "SecureP@ssw0rd123";

    for (let i = 0; i < RATE_LIMITS.registerIp.limit; i++) {
      const u = `${username}_${i}`;
      const req = await buildRegisterRequest(
        { username: u, password },
        { origin: "http://localhost:3000", host: "localhost:3000", xForwardedFor: ip },
      );
      const res = await registerPost(req);
      expect(res.status).toBe(201);
    }

    const blockedReq = await buildRegisterRequest(
      { username: `${username}_blocked`, password },
      { origin: "http://localhost:3000", host: "localhost:3000", xForwardedFor: ip },
    );
    const blockedRes = await registerPost(blockedReq);
    expect(blockedRes.status).toBe(429);
    const json = (await blockedRes.json()) as { ok: false; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("cross-origin register returns 403 (CSRF)", async () => {
    const username = makeUniqueUser();
    const password = "SecureP@ssw0rd123";
    const req = await buildRegisterRequest(
      { username, password },
      { origin: "http://evil.com", host: "localhost:3000" },
    );
    const res = await registerPost(req);
    expect(res.status).toBe(403);
    const json = (await res.json()) as { ok: false; error: { code: string } };
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("CSRF_VIOLATION");
  });
});
