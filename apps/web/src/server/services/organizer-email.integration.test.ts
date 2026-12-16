// Month 2 #432: enrollment path for existing (pre-verification) organizer rows,
// against a real Postgres. See docs/month-2/organizer-email-migration.md.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { organizerEnrollmentContext } from "@/lib/validation/email-verification";
import { verifiedEmailFixture, cleanupVerifiedEmailFixtures } from "@/test-helpers/verified-email";
import { getOrganizerEmailStatus, saveVerifiedOrganizerEmail } from "./organizer-email";

const PREFIX = "it_enroll_";
const unique = () => `${PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** A legacy organizer row, as it exists for accounts created before email verification. */
function legacyOrganizer() {
  return prisma.user.create({
    data: { username: unique(), passwordHash: "x", role: "ORGANIZER" },
    select: { id: true },
  });
}

describe("organizer email enrollment (integration)", () => {
  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
  });
  afterAll(async () => {
    await cleanupVerifiedEmailFixtures();
    await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.$disconnect();
  });

  it("leaves legacy rows untouched until the organizer enrolls (no backfill)", async () => {
    const { id } = await legacyOrganizer();
    expect(await getOrganizerEmailStatus(id)).toEqual({ email: null, emailVerifiedAt: null });
  });

  it("enrolls a legacy organizer, sets emailVerifiedAt, and consumes the proof once", async () => {
    const { id } = await legacyOrganizer();
    const proof = await verifiedEmailFixture(organizerEnrollmentContext(id));
    const saved = await saveVerifiedOrganizerEmail(id, proof.email, proof.emailVerificationToken);
    expect(saved.email).toBe(proof.email);
    const row = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(row.email).toBe(proof.email);
    expect(row.emailVerifiedAt).toBeInstanceOf(Date);
    await expect(
      saveVerifiedOrganizerEmail(id, proof.email, proof.emailVerificationToken),
    ).rejects.toMatchObject({ code: "EMAIL_VERIFICATION_REQUIRED" });
  });

  it("rejects a signup proof or another account's enrollment proof", async () => {
    const { id } = await legacyOrganizer();
    const other = await legacyOrganizer();
    for (const context of ["signup", organizerEnrollmentContext(other.id)]) {
      const proof = await verifiedEmailFixture(context);
      await expect(
        saveVerifiedOrganizerEmail(id, proof.email, proof.emailVerificationToken),
      ).rejects.toMatchObject({ code: "EMAIL_VERIFICATION_REQUIRED" });
    }
    expect(await getOrganizerEmailStatus(id)).toEqual({ email: null, emailVerifiedAt: null });
  });

  it("refuses an address that belongs to another account", async () => {
    const owner = await legacyOrganizer();
    const ownerProof = await verifiedEmailFixture(organizerEnrollmentContext(owner.id));
    await saveVerifiedOrganizerEmail(owner.id, ownerProof.email, ownerProof.emailVerificationToken);

    const { id } = await legacyOrganizer();
    const proof = await verifiedEmailFixture(organizerEnrollmentContext(id), ownerProof.email);
    await expect(
      saveVerifiedOrganizerEmail(id, proof.email, proof.emailVerificationToken),
    ).rejects.toMatchObject({ code: "EMAIL_ALREADY_REGISTERED", status: 409 });
    expect(await getOrganizerEmailStatus(id)).toEqual({ email: null, emailVerifiedAt: null });
  });

  it("changes a verified email only with a proof for the new address", async () => {
    const { id } = await legacyOrganizer();
    const first = await verifiedEmailFixture(organizerEnrollmentContext(id));
    await saveVerifiedOrganizerEmail(id, first.email, first.emailVerificationToken);
    const next = await verifiedEmailFixture(organizerEnrollmentContext(id));
    await saveVerifiedOrganizerEmail(id, next.email, next.emailVerificationToken);
    expect((await getOrganizerEmailStatus(id)).email).toBe(next.email);
  });
});
