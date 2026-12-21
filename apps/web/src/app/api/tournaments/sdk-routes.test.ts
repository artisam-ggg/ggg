import { beforeEach, describe, expect, it, vi } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";

vi.mock("@/server/services/email-verification", () => ({
  requireEmailVerification: vi.fn(async () => ({ verifiedAt: new Date() })),
  EmailVerificationError: class EmailVerificationError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly status = 400,
    ) {
      super(message);
    }
  },
}));

const tournamentId = "c123456789012345678901234";
const address = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const organizer = address(1);
const referee = address(2);
const players = [3, 4, 5, 6, 7].map(address);

const mocks = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  userId: "owner",
  submitResult: { hash: "hash", status: "SUCCESS", contractId: "CCONTRACT" } as {
    hash: string;
    status: "SUCCESS" | "FAILED";
    contractId?: string;
  },
  built: vi.fn(),
  submit: vi.fn(),
  lookup: vi.fn(),
  validate: vi.fn(),
  saved: vi.fn(),
  prepared: vi.fn(),
  forgetPrepared: vi.fn(),
  participantUpsert: vi.fn(),
  joinSubmissionDelete: vi.fn(),
  requireCurrent: vi.fn(),
  readTournament: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  env: {
    APP_URL: "http://localhost:3000",
    STELLAR_NETWORK: "testnet",
    NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
    ESCROW_WASM_HASH: "b704f577f1715d965f9ba24f2cebf49df52735d42c9a4cd2a93781d612a46dd9",
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run(prisma)),
    tournament: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mocks.row = {
          id: tournamentId,
          ...data,
          contractId: null,
          deployTxHash: null,
          pendingDeployTxHash: null,
        };
        return mocks.row;
      }),
      findUnique: vi.fn(
        async () =>
          mocks.row && {
            ...mocks.row,
            participants: players.map((playerAddr) => ({
              playerAddr,
              joinedAt: new Date("2026-09-22T00:00:00Z"),
              joinTxHash: null,
            })),
          },
      ),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(mocks.row!, data);
        return mocks.row;
      }),
    },
    participant: {
      findUnique: vi.fn(async () => null),
      upsert: mocks.participantUpsert,
      count: vi.fn(async () => 0),
    },
    emailVerification: { updateMany: vi.fn(async () => ({ count: 1 })) },
    joinSubmission: {
      findUnique: vi.fn(async () => ({
        submittedAt: new Date("2026-09-22T00:00:00Z"),
        email: "player@gmail.com",
        emailVerifiedAt: new Date(),
        tournamentId,
        playerAddr: players[0],
      })),
      upsert: vi.fn(async () => ({
        submittedAt: new Date("2026-09-22T00:00:00Z"),
        email: "player@gmail.com",
        emailVerifiedAt: new Date(),
      })),
      deleteMany: mocks.joinSubmissionDelete,
      update: vi.fn(),
    },
  },
}));
vi.mock("@/lib/stellar/escrow-sdk", () => {
  const sdk = {
    buildDeploy: vi.fn(async () => ({
      xdr: "BUILT",
      hash: "hash",
      intent: "deploy",
      source: "source",
      networkPassphrase: "passphrase",
    })),
    buildJoin: vi.fn(async () => ({
      xdr: "BUILT",
      hash: "hash",
      intent: "join",
      source: "source",
      networkPassphrase: "passphrase",
    })),
    buildFinalize: vi.fn(async () => ({
      xdr: "BUILT",
      hash: "hash",
      intent: "finalize",
      source: "source",
      networkPassphrase: "passphrase",
    })),
    buildCancel: vi.fn(async () => ({
      xdr: "BUILT",
      hash: "hash",
      intent: "cancel",
      source: "source",
      networkPassphrase: "passphrase",
    })),
    buildClaimRefund: vi.fn(async () => ({
      xdr: "BUILT",
      hash: "hash",
      intent: "claim_refund",
      source: "source",
      networkPassphrase: "passphrase",
    })),
    validateSignedXdr: mocks.validate,
    readTournament: mocks.readTournament,
    readPool: vi.fn(async () => 50n),
    readRefundClaimedPlayers: vi.fn(async () => [] as string[]),
    readSettlementDeadline: vi.fn(async () => 1_800_000_000n),
    readFinished: vi.fn(async () => false),
    submit: mocks.submit,
    lookup: mocks.lookup,
  };
  mocks.built.mockReturnValue(sdk);
  return {
    CURRENT_ESCROW_WASM_HASH: "b704f577f1715d965f9ba24f2cebf49df52735d42c9a4cd2a93781d612a46dd9",
    escrowSdk: mocks.built,
    escrowToken: vi.fn(() => "CTOKEN"),
    escrowVersion: vi.fn(async () => "CURRENT"),
    requireCurrentEscrow: mocks.requireCurrent,
    requireRefundEscrow: mocks.requireCurrent,
    savePrepared: mocks.saved,
    findPrepared: mocks.prepared,
    forgetPrepared: mocks.forgetPrepared,
    deploymentSalt: vi.fn(() => new Uint8Array(32)),
  };
});
vi.mock("@/lib/auth-guards", () => ({
  requireUser: vi.fn(async () => ({ id: mocks.userId, role: "ORGANIZER", username: "owner" })),
  AuthError: class AuthError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
}));
vi.mock("@/lib/csrf", () => ({
  assertSameOrigin: vi.fn(),
  CsrfError: class CsrfError extends Error {},
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/server/services/idempotency", () => ({
  withIdempotency: vi.fn(async (_key: string, run: () => Promise<unknown>) => run()),
}));

import { POST as create } from "./route";
import { GET as detail } from "./[id]/route";
import { POST as deployOrSubmit } from "./[id]/submit/route";
import { POST as join } from "./[id]/join/route";
import { GET as joinEligibility } from "./[id]/join/eligibility/route";
import { POST as finalize } from "./[id]/finalize/route";
import { POST as cancel } from "./[id]/cancel/route";
import { POST as refund } from "./[id]/refund/route";
import { requireUser, AuthError } from "@/lib/auth-guards";
import { EscrowSdkError } from "@goodgameguild/escrow-sdk";
import { withIdempotency } from "@/server/services/idempotency";
import { assertSameOrigin, CsrfError } from "@/lib/csrf";
import { rateLimit } from "@/lib/rate-limit";
import { getTournamentDisplayStatus } from "@/server/services/tournaments";
import { prisma } from "@/lib/db";
import {
  requireEmailVerification,
  EmailVerificationError,
} from "@/server/services/email-verification";

const ctx = { params: Promise.resolve({ id: tournamentId }) };
const deadline = Math.floor(Date.now() / 1000) + 2 * 60 * 60;
function request(path: string, body: unknown, extra: Record<string, string> = {}) {
  return new Request(`http://localhost:3000/api/tournaments${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "idempotency-key": "key",
      ...extra,
    },
    body: JSON.stringify(
      path.endsWith("/join") && body && typeof body === "object"
        ? { emailVerificationToken: "a".repeat(64), ...body }
        : body,
    ),
  }) as never;
}
const signed = { signedXdr: "AAAAAgAAAAA=", intent: "deploy" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userId = "owner";
  mocks.row = {
    id: tournamentId,
    organizerId: "owner",
    organizerAddr: organizer,
    refereeAddr: referee,
    status: "ACTIVE",
    contractId: "CCONTRACT",
    entryFee: 10n,
    distributionBps: [10000],
    settlementDeadline: new Date(Date.now() + 60 * 60 * 1000),
    deadlineConfirmedAt: new Date(),
    tokenAddr: "CTOKEN",
    deployTxHash: null,
    pendingDeployTxHash: null,
    events: [],
    payouts: [],
    coverImageKey: null,
  };
  mocks.readTournament.mockResolvedValue({ settlement_deadline: 1_800_000_000n });
  mocks.submitResult = { hash: "hash", status: "SUCCESS", contractId: "CCONTRACT" };
  mocks.submit.mockImplementation(async () => mocks.submitResult);
  mocks.lookup.mockResolvedValue({ hash: "hash", status: "PENDING" });
  mocks.requireCurrent.mockResolvedValue(mocks.built());
  mocks.saved.mockImplementation(async () => ({ unsignedXdr: "BUILT", network: "testnet" }));
  mocks.prepared.mockImplementation(async (_id, _xdr, intent) => ({
    xdr: "BUILT",
    hash: "hash",
    intent,
    source:
      intent === "deploy" || intent === "cancel"
        ? organizer
        : intent === "finalize"
          ? referee
          : players[0],
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CCONTRACT",
  }));
});

// Refund and expiry paths need a deadline that has already passed.
const PAST_DEADLINE = () => new Date(Date.now() - 1000);

describe("SDK-backed tournament routes", () => {
  it("identifies duplicate wallet entries separately from other join conflicts", async () => {
    vi.mocked(prisma.participant.findUnique).mockResolvedValueOnce({
      playerAddr: players[0],
      tournamentId,
    } as never);
    const response = await join(
      request(`/${tournamentId}/join`, {
        playerAddress: players[0],
        name: "Player 1",
        contactNumber: "+1234567890",
        email: "player@gmail.com",
      }),
      ctx,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "ALREADY_JOINED" } });
    expect(prisma.participant.findUnique).toHaveBeenCalledWith({
      where: { tournamentId_playerAddr: { tournamentId, playerAddr: players[0] } },
    });
    expect(mocks.built().buildJoin).not.toHaveBeenCalled();
    expect(prisma.joinSubmission.upsert).not.toHaveBeenCalled();
  });

  it("does not prepare a join without valid email ownership proof", async () => {
    vi.mocked(requireEmailVerification).mockRejectedValueOnce(
      new EmailVerificationError("EMAIL_VERIFICATION_REQUIRED", "Verify your Gmail", 403),
    );
    const response = await join(
      request(`/${tournamentId}/join`, {
        playerAddress: players[0],
        name: "Player 1",
        contactNumber: "+1234567890",
        email: "player@gmail.com",
      }),
      ctx,
    );
    expect(response.status).toBe(403);
    expect(mocks.built().buildJoin).not.toHaveBeenCalled();
  });

  describe("join email verification gate (#431)", () => {
    const joinBody = {
      playerAddress: players[0],
      name: "Player 1",
      contactNumber: "+1234567890",
      email: "player@gmail.com",
    };

    it("checks the proof against the exact (email, tournament, wallet) before and while consuming it", async () => {
      vi.mocked(requireEmailVerification).mockResolvedValue({
        id: "proof",
        verifiedAt: new Date(),
      } as never);
      const response = await join(request(`/${tournamentId}/join`, joinBody), ctx);
      expect(response.status).toBe(200);
      const context = `join:${tournamentId}:${players[0]}`;
      expect(vi.mocked(requireEmailVerification).mock.calls).toEqual([
        ["player@gmail.com", "a".repeat(64), context],
        ["player@gmail.com", "a".repeat(64), context, prisma],
      ]);
      expect(prisma.emailVerification.updateMany).toHaveBeenCalledWith({
        where: { id: "proof", consumedAt: null, expiresAt: { gt: expect.any(Date) } },
        data: { consumedAt: expect.any(Date) },
      });
      expect(mocks.built().buildJoin).toHaveBeenCalledOnce();
      expect(prisma.joinSubmission.upsert).toHaveBeenCalledOnce();
      vi.mocked(requireEmailVerification).mockReset();
      vi.mocked(requireEmailVerification).mockImplementation(
        async () => ({ verifiedAt: new Date() }) as never,
      );
    });

    it.each([
      "expired",
      "reused",
      "mismatched email",
      "mismatched wallet",
      "mismatched tournament",
    ])("a %s proof never reaches transaction preparation or signing", async () => {
      vi.mocked(requireEmailVerification).mockRejectedValueOnce(
        new EmailVerificationError(
          "EMAIL_VERIFICATION_REQUIRED",
          "Your email verification expired or does not match.",
          403,
        ),
      );
      const response = await join(request(`/${tournamentId}/join`, joinBody), ctx);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        error: { code: "EMAIL_VERIFICATION_REQUIRED" },
      });
      expect(mocks.built().buildJoin).not.toHaveBeenCalled();
      expect(prisma.emailVerification.updateMany).not.toHaveBeenCalled();
      expect(prisma.joinSubmission.upsert).not.toHaveBeenCalled();
    });

    it("a proof consumed by a concurrent prepare cannot be recorded for submission", async () => {
      vi.mocked(prisma.emailVerification.updateMany).mockResolvedValueOnce({ count: 0 });
      const response = await join(request(`/${tournamentId}/join`, joinBody), ctx);
      expect(response.status).toBe(403);
      expect(prisma.joinSubmission.upsert).not.toHaveBeenCalled();
    });

    it("a prepared join without a verified submission record cannot be submitted", async () => {
      vi.mocked(prisma.joinSubmission.findUnique).mockResolvedValueOnce(null);
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
        ctx,
      );
      expect(response.status).toBe(403);
      expect(mocks.participantUpsert).not.toHaveBeenCalled();
    });

    it("a join submitted from a different wallet than the verified one is rejected", async () => {
      vi.mocked(prisma.joinSubmission.findUnique).mockResolvedValueOnce({
        submittedAt: new Date(),
        email: "player@gmail.com",
        emailVerifiedAt: new Date(),
        tournamentId,
        playerAddr: players[1],
      } as never);
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
        ctx,
      );
      expect(response.status).toBe(403);
      expect(mocks.participantUpsert).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["email", "EMAIL_ALREADY_JOINED"],
    ["pending_wallet", "JOIN_PENDING"],
  ])("blocks a reused %s before asking for a transaction signature", async (kind, code) => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ kind }]);
    const response = await join(
      request(`/${tournamentId}/join`, {
        playerAddress: players[0],
        name: "Player 1",
        contactNumber: "+1234567890",
        email: "player@gmail.com",
      }),
      ctx,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code } });
    expect(mocks.built().buildJoin).not.toHaveBeenCalled();
  });

  it("rechecks the Gmail reservation before broadcasting a previously prepared join", async () => {
    // First query acquires the lock; the second checks the identity under that lock.
    vi.mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ kind: "email" }]);
    const response = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
      ctx,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "EMAIL_ALREADY_JOINED" } });
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(prisma.joinSubmission.update).not.toHaveBeenCalled();
  });

  it("rejects a signed join with unverified preparation metadata before submission", async () => {
    vi.mocked(prisma.joinSubmission.findUnique).mockResolvedValueOnce({
      email: "player@gmail.com",
      emailVerifiedAt: null,
      tournamentId,
      playerAddr: players[0],
    } as never);
    const response = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
      ctx,
    );
    expect(response.status).toBe(403);
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it.each([undefined, "", "invalid"])(
    "rejects a missing or invalid join email %s",
    async (email) => {
      const response = await join(
        request(`/${tournamentId}/join`, {
          playerAddress: players[0],
          name: "Player 1",
          contactNumber: "+1234567890",
          email,
        }),
        ctx,
      );
      expect(response.status).toBe(400);
      expect(mocks.built().buildJoin).not.toHaveBeenCalled();
    },
  );

  it("persists private email through transaction preparation and confirmation", async () => {
    const response = await join(
      request(`/${tournamentId}/join`, {
        playerAddress: players[0],
        name: "Player 1",
        contactNumber: "+1234567890",
        email: " player@gmail.com ",
      }),
      ctx,
    );
    expect(response.status).toBe(200);
    expect(prisma.joinSubmission.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ email: "player@gmail.com" }),
        update: expect.objectContaining({ email: "player@gmail.com" }),
      }),
    );
    vi.mocked(prisma.joinSubmission.findUnique).mockResolvedValueOnce({
      submittedAt: new Date("2026-09-22T00:00:00Z"),
      email: "player@gmail.com",
      emailVerifiedAt: new Date(),
      tournamentId,
      playerAddr: players[0],
    } as never);
    expect(
      (await deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx))
        .status,
    ).toBe(200);
    // The proof time is kept with the address: only proven emails get notices (#444).
    const verified = { email: "player@gmail.com", emailVerifiedAt: expect.any(Date) };
    expect(mocks.participantUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining(verified),
        update: expect.objectContaining(verified),
      }),
    );
  });
  it("creates one prepared constructor and activates only after confirmed deployment", async () => {
    const created = await create(
      request("", {
        name: "Cup",
        gameTitle: "Game",
        asset: "XLM",
        entryFee: "10",
        organizerAddress: organizer,
        refereeAddress: referee,
        settlementDeadline: deadline,
        distributionBps: [10000],
      }),
    );
    expect(created.status).toBe(201);
    expect(mocks.row?.status).toBe("DRAFT");
    expect(mocks.built().buildDeploy).toHaveBeenCalledOnce();
    const result = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(result.status).toBe(200);
    expect(mocks.validate).toHaveBeenCalledOnce();
    expect(mocks.row?.status).toBe("ACTIVE");
    expect(mocks.forgetPrepared).toHaveBeenCalledWith("hash");
  });

  describe("join-time eligibility recheck (#442)", () => {
    const joinBody = {
      playerAddress: players[0],
      name: "Player 1",
      contactNumber: "+1234567890",
      email: "player@gmail.com",
    };
    const eligibilityRequest = () =>
      new Request(
        `http://localhost:3000/api/tournaments/${tournamentId}/join/eligibility`,
      ) as never;

    it.each([
      ["FULL", { maxParticipants: 2 }, 2, "full"],
      ["DEADLINE_PASSED", { settlementDeadline: new Date(Date.now() - 1000) }, 0, "deadline"],
      ["CANCELLED", { status: "CANCELLED" }, 0, "cancelled"],
      ["FINISHED", { status: "FINISHED" }, 0, "finished"],
    ])(
      "blocks a %s join before the email proof is used or a transaction is built",
      async (_reason, patch, confirmed, text) => {
        Object.assign(mocks.row!, patch);
        vi.mocked(prisma.participant.count).mockResolvedValueOnce(confirmed);
        const response = await join(request(`/${tournamentId}/join`, joinBody), ctx);
        expect(response.status).toBe(409);
        const body = await response.json();
        expect(body).toMatchObject({ ok: false, error: { code: "JOIN_INELIGIBLE" } });
        expect(body.error.message.toLowerCase()).toContain(text);
        expect(requireEmailVerification).not.toHaveBeenCalled();
        expect(mocks.built().buildJoin).not.toHaveBeenCalled();
        expect(prisma.emailVerification.updateMany).not.toHaveBeenCalled();
        expect(prisma.joinSubmission.upsert).not.toHaveBeenCalled();
      },
    );

    it("rechecks under the join lock, so a tournament that filled while preparing is not recorded", async () => {
      mocks.row!.maxParticipants = 1;
      vi.mocked(prisma.participant.count).mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      const response = await join(request(`/${tournamentId}/join`, joinBody), ctx);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { code: "JOIN_INELIGIBLE" } });
      expect(prisma.joinSubmission.upsert).not.toHaveBeenCalled();
    });

    it("lets an Unlisted tournament be joined through its direct link", async () => {
      mocks.row!.visibility = "UNLISTED";
      const response = await join(request(`/${tournamentId}/join`, joinBody), ctx);
      expect(response.status).toBe(200);
    });

    it("refuses the first broadcast of a signed join that went stale", async () => {
      mocks.row!.maxParticipants = 1;
      vi.mocked(prisma.participant.count).mockResolvedValueOnce(1);
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
        ctx,
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { code: "JOIN_INELIGIBLE" } });
      expect(mocks.submit).not.toHaveBeenCalled();
      expect(mocks.participantUpsert).not.toHaveBeenCalled();
      expect(prisma.joinSubmission.update).not.toHaveBeenCalled();
    });

    it("still reconciles a join that was already broadcast, even after the deadline", async () => {
      mocks.row!.settlementDeadline = PAST_DEADLINE();
      vi.mocked(prisma.joinSubmission.findUnique).mockResolvedValueOnce({
        tournamentId,
        playerAddr: players[0],
        email: "player@gmail.com",
        emailVerifiedAt: new Date(),
        submittedAt: new Date(),
        submissionStartedAt: new Date(),
      } as never);
      mocks.lookup.mockResolvedValueOnce({ hash: "hash", status: "SUCCESS" });
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
        ctx,
      );
      expect(response.status).toBe(200);
      expect(mocks.submit).not.toHaveBeenCalled();
    });

    it("reports eligibility read-only for the join card", async () => {
      const open = await joinEligibility(eligibilityRequest(), ctx);
      expect(await open.json()).toEqual({ ok: true, data: { eligible: true } });

      mocks.row!.maxParticipants = 1;
      vi.mocked(prisma.participant.count).mockResolvedValueOnce(1);
      const full = await joinEligibility(eligibilityRequest(), ctx);
      expect(await full.json()).toMatchObject({
        ok: true,
        data: { eligible: false, reason: "FULL" },
      });
      expect(mocks.built().buildJoin).not.toHaveBeenCalled();
    });

    it("returns 404 for an unknown tournament and 429 when rate limited", async () => {
      mocks.row = null;
      expect((await joinEligibility(eligibilityRequest(), ctx)).status).toBe(404);
      vi.mocked(rateLimit).mockResolvedValueOnce({ ok: false } as never);
      expect((await joinEligibility(eligibilityRequest(), ctx)).status).toBe(429);
    });
  });

  it("builds a join and records a participant only after confirmation", async () => {
    expect(
      (
        await join(
          request(`/${tournamentId}/join`, {
            playerAddress: players[0],
            name: "Player 1",
            contactNumber: "+1234567890",
            email: "player@gmail.com",
          }),
          ctx,
        )
      ).status,
    ).toBe(200);
    mocks.submitResult = { hash: "hash", status: "FAILED" };
    expect(
      (await deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx))
        .status,
    ).toBe(422);
    expect(mocks.participantUpsert).not.toHaveBeenCalled();
  });

  it("persists a participant only for a confirmed SDK join", async () => {
    const response = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
      ctx,
    );
    expect(response.status).toBe(200);
    expect(mocks.participantUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ playerAddr: players[0] }) }),
    );
  });

  it("clears a definitely rejected join so a fresh retry can succeed", async () => {
    mocks.submit.mockRejectedValueOnce(
      new EscrowSdkError("SUBMIT_REJECTED", "Stellar rejected the transaction", "hash"),
    );

    const rejected = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
      ctx,
    );
    expect(rejected.status).toBe(422);
    expect(mocks.joinSubmissionDelete).toHaveBeenCalledWith({ where: { txHash: "hash" } });

    const retried = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
      ctx,
    );
    expect(retried.status).toBe(200);
    expect(mocks.participantUpsert).toHaveBeenCalledOnce();
  });

  it("retains an uncertain join submission for later reconciliation", async () => {
    mocks.submit.mockRejectedValueOnce(
      new EscrowSdkError("TX_TIMEOUT", "Transaction confirmation timed out", "hash"),
    );

    const response = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
      ctx,
    );

    expect(response.status).toBe(504);
    expect(mocks.joinSubmissionDelete).not.toHaveBeenCalled();
    expect(prisma.joinSubmission.update).toHaveBeenCalledWith({
      where: { txHash: "hash" },
      data: { submissionStartedAt: expect.any(Date) },
    });
  });

  it.each(["PENDING", "SUCCESS", "FAILED"])(
    "reconciles an already-started join with status %s without rebroadcasting",
    async (status) => {
      vi.mocked(prisma.joinSubmission.findUnique).mockResolvedValueOnce({
        tournamentId,
        playerAddr: players[0],
        email: "player@gmail.com",
        emailVerifiedAt: new Date(),
        submittedAt: new Date(),
        submissionStartedAt: new Date(),
      } as never);
      mocks.lookup.mockResolvedValueOnce({ hash: "hash", status });
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent: "join" }),
        ctx,
      );
      expect(response.status).toBe(status === "PENDING" ? 504 : status === "FAILED" ? 422 : 200);
      expect(mocks.lookup).toHaveBeenCalledWith("hash", "join");
      expect(mocks.submit).not.toHaveBeenCalled();
      if (status === "PENDING") expect(mocks.joinSubmissionDelete).not.toHaveBeenCalled();
      if (status === "SUCCESS") expect(mocks.participantUpsert).toHaveBeenCalledOnce();
      if (status === "FAILED") expect(mocks.joinSubmissionDelete).toHaveBeenCalledOnce();
    },
  );

  it("keeps a deployment draft pending when confirmation is uncertain", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      settlementDeadline: new Date(Date.now() + 2 * 60 * 60 * 1000),
    });
    mocks.submit.mockRejectedValueOnce(new EscrowSdkError("TX_TIMEOUT", "Unconfirmed", "hash"));
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(504);
    expect(mocks.row?.status).toBe("DRAFT");
    expect(mocks.row?.pendingDeployTxHash).toBe("hash");
    expect(mocks.forgetPrepared).not.toHaveBeenCalled();
  });

  it("recovers a late successful deployment before checking an expired deadline", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      pendingDeployTxHash: "old-hash",
    });
    mocks.lookup.mockResolvedValueOnce({ hash: "old-hash", status: "SUCCESS", contractId: "COLD" });
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(200);
    expect(mocks.row).toMatchObject({
      status: "ACTIVE",
      contractId: "COLD",
      pendingDeployTxHash: null,
    });
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("does not replace a different deployment while its outcome is pending", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      pendingDeployTxHash: "old-hash",
      settlementDeadline: new Date(Date.now() + 60_000),
    });
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(504);
    expect(mocks.row?.pendingDeployTxHash).toBe("old-hash");
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("clears a confirmed failed deployment of the same hash", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      pendingDeployTxHash: "hash",
      settlementDeadline: new Date(Date.now() + 60_000),
    });
    mocks.lookup.mockResolvedValueOnce({ hash: "hash", status: "FAILED" });
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(422);
    expect(mocks.row?.pendingDeployTxHash).toBeNull();
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(mocks.forgetPrepared).toHaveBeenCalledWith("hash");
  });

  it("recovers a rejected submission that landed successfully", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      settlementDeadline: new Date(Date.now() + 60_000),
    });
    mocks.submit.mockRejectedValueOnce(new EscrowSdkError("SUBMIT_REJECTED", "Rejected", "hash"));
    mocks.lookup.mockResolvedValueOnce({ hash: "hash", status: "SUCCESS", contractId: "CRECOVER" });
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(200);
    expect(mocks.row).toMatchObject({ status: "ACTIVE", contractId: "CRECOVER" });
  });

  it("keeps a rejected submission pending when lookup remains uncertain", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      pendingDeployTxHash: "hash",
      settlementDeadline: new Date(Date.now() + 60_000),
    });
    mocks.submit.mockRejectedValueOnce(new EscrowSdkError("SUBMIT_REJECTED", "Rejected", "hash"));
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ error: { code: "TX_TIMEOUT" } });
    expect(mocks.row?.pendingDeployTxHash).toBe("hash");
    expect(mocks.forgetPrepared).not.toHaveBeenCalled();
  });

  it("clears a rejected first deployment so a new hash can be submitted", async () => {
    Object.assign(mocks.row!, {
      status: "DRAFT",
      contractId: null,
      settlementDeadline: new Date(Date.now() + 60_000),
    });
    mocks.submit.mockRejectedValueOnce(new EscrowSdkError("SUBMIT_REJECTED", "Rejected", "hash"));
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "SUBMIT_REJECTED" } });
    expect(mocks.row?.pendingDeployTxHash).toBeNull();
    expect(mocks.forgetPrepared).toHaveBeenCalledWith("hash");
  });

  it("rejects an expired unsubmitted deployment", async () => {
    mocks.row!.settlementDeadline = PAST_DEADLINE();
    Object.assign(mocks.row!, { status: "DRAFT", contractId: null });
    const response = await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx);
    expect(response.status).toBe(409);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("derives refund display status only after a confirmed deadline", () => {
    const base = {
      status: "ACTIVE" as const,
      settlementDeadline: new Date(0),
      deadlineConfirmedAt: new Date(0),
      participantAddresses: [players[0]!],
      refundClaimedPlayers: [] as string[],
    };
    expect(getTournamentDisplayStatus(base, 1)).toBe("REFUNDS_OPEN");
    expect(getTournamentDisplayStatus({ ...base, refundClaimedPlayers: [players[0]!] }, 1)).toBe(
      "REFUNDED",
    );
    expect(getTournamentDisplayStatus({ ...base, deadlineConfirmedAt: null }, 1)).toBe("ACTIVE");
  });

  it("derives cancelled refund progress from confirmed participants and events", () => {
    const cancelled = {
      status: "CANCELLED" as const,
      settlementDeadline: new Date(0),
      deadlineConfirmedAt: new Date(0),
      participantAddresses: [players[0]!],
      refundClaimedPlayers: [] as string[],
    };

    expect(getTournamentDisplayStatus(cancelled, 1)).toBe("REFUNDS_OPEN");
    expect(
      getTournamentDisplayStatus({ ...cancelled, refundClaimedPlayers: [players[0]!] }, 1),
    ).toBe("REFUNDED");
    expect(getTournamentDisplayStatus({ ...cancelled, participantAddresses: [] }, 1)).toBe(
      "CANCELLED",
    );
  });

  it.each([[players[0]!], [players[0]!, players[1]!, players[2]!]])(
    "builds ordered finalize winners",
    async (...winners) => {
      mocks.row!.distributionBps = winners.map((_, i) =>
        i === 0 ? 10000 - (winners.length - 1) * 1000 : 1000,
      );
      const response = await finalize(
        request(`/${tournamentId}/finalize`, { winners }, { "x-wallet-address": referee }),
        ctx,
      );
      expect(response.status).toBe(200);
      expect(mocks.built().buildFinalize).toHaveBeenCalledWith(referee, winners);
    },
  );

  it("rejects an unregistered winner and a non-referee", async () => {
    expect(
      (
        await finalize(
          request(
            `/${tournamentId}/finalize`,
            { winners: [organizer] },
            { "x-wallet-address": referee },
          ),
          ctx,
        )
      ).status,
    ).toBe(422);
    expect(
      (
        await finalize(
          request(
            `/${tournamentId}/finalize`,
            { winners: [players[0]] },
            { "x-wallet-address": organizer },
          ),
          ctx,
        )
      ).status,
    ).toBe(403);
  });

  it("rejects duplicate winners and wrong payout-vector length", async () => {
    expect(
      (
        await finalize(
          request(
            `/${tournamentId}/finalize`,
            { winners: [players[0], players[0]] },
            { "x-wallet-address": referee },
          ),
          ctx,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await finalize(
          request(
            `/${tournamentId}/finalize`,
            { winners: [players[0], players[1]] },
            { "x-wallet-address": referee },
          ),
          ctx,
        )
      ).status,
    ).toBe(409);
  });

  it("builds cancel and a deadline refund for the contract-selected recipient", async () => {
    mocks.row!.settlementDeadline = PAST_DEADLINE();
    expect((await cancel(request(`/${tournamentId}/cancel`, {}), ctx)).status).toBe(200);
    expect(
      (
        await refund(
          request(`/${tournamentId}/refund`, {
            playerAddress: players[0],
            submitterAddress: players[1],
          }),
          ctx,
        )
      ).status,
    ).toBe(200);
    expect(mocks.built().buildClaimRefund).toHaveBeenCalledWith(players[1], players[0]);
  });

  it("does not misreport a generic refund simulation failure as an asset mismatch", async () => {
    mocks.row!.settlementDeadline = PAST_DEADLINE();
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks
      .built()
      .buildClaimRefund.mockRejectedValueOnce(
        new EscrowSdkError("SIMULATION_FAILED", "Escrow simulation failed"),
      );

    const response = await refund(
      request(`/${tournamentId}/refund`, {
        playerAddress: players[0],
        submitterAddress: players[0],
      }),
      ctx,
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      ok: false,
      error: {
        code: "SIMULATION_FAILED",
        message: "The refund could not be simulated. Refresh the tournament status and try again.",
      },
    });
    expect(diagnostic).not.toHaveBeenCalled();
    diagnostic.mockRestore();
  });

  it("reports an already paid refund as a conflict rather than a wrong asset", async () => {
    mocks.row!.settlementDeadline = PAST_DEADLINE();
    mocks
      .built()
      .buildClaimRefund.mockRejectedValueOnce(
        new EscrowSdkError("REFUND_ALREADY_CLAIMED", "This player's refund has already been paid"),
      );
    const response = await refund(
      request(`/${tournamentId}/refund`, {
        playerAddress: players[0],
        submitterAddress: players[0],
      }),
      ctx,
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("REFUND_ALREADY_CLAIMED");
  });

  it("reconciles missed refund events from a known older escrow without blocking remaining claims", async () => {
    mocks.row!.settlementDeadline = PAST_DEADLINE();
    const { escrowVersion } = await import("@/lib/stellar/escrow-sdk");
    vi.mocked(escrowVersion).mockResolvedValueOnce("UNSUPPORTED");
    mocks.built().readRefundClaimedPlayers.mockResolvedValueOnce([players[0], players[2]]);
    mocks
      .built()
      .readSettlementDeadline.mockResolvedValueOnce(BigInt(Math.floor(Date.now() / 1000) - 60));
    mocks.built().readPool.mockResolvedValueOnce(30n);
    const response = await detail(
      new Request(`http://localhost:3000/api/tournaments/${tournamentId}`) as never,
      ctx,
    );
    const { data } = await response.json();
    expect(data.refundClaimedPlayers).toEqual([players[0], players[2]]);
    expect(data.refundsSupported).toBe(true);
    expect(data.refundsClaimable).toBe(true);
    expect(data.pool).toBe("30");
    expect(data.contractVersion).toBe("UNSUPPORTED");
  });

  it("marks finalize and cancel only after confirmed SDK submissions", async () => {
    mocks.submitResult = { hash: "hash", status: "FAILED" };
    expect(
      (
        await deployOrSubmit(
          request(`/${tournamentId}/submit`, { ...signed, intent: "finalize" }),
          ctx,
        )
      ).status,
    ).toBe(422);
    expect(mocks.row?.status).toBe("ACTIVE");
    mocks.submitResult = { hash: "hash", status: "SUCCESS" };
    expect(
      (
        await deployOrSubmit(
          request(`/${tournamentId}/submit`, { ...signed, intent: "finalize" }),
          ctx,
        )
      ).status,
    ).toBe(200);
    expect(mocks.row?.status).toBe("FINISHED");
    mocks.row!.status = "ACTIVE";
    expect(
      (
        await deployOrSubmit(
          request(`/${tournamentId}/submit`, { ...signed, intent: "cancel" }),
          ctx,
        )
      ).status,
    ).toBe(200);
    expect(mocks.row?.status).toBe("CANCELLED");
  });

  it("leaves refund status to the confirmed event subscriber", async () => {
    const response = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, intent: "claim_refund" }),
      ctx,
    );
    expect(response.status).toBe(200);
    expect(mocks.row?.status).toBe("ACTIVE");
  });

  it("preserves owner checks and rejects removed initialize intent", async () => {
    mocks.userId = "other";
    expect((await cancel(request(`/${tournamentId}/cancel`, {}), ctx)).status).toBe(403);
    expect(
      (
        await deployOrSubmit(
          request(`/${tournamentId}/submit`, { ...signed, intent: "initialize" }),
          ctx,
        )
      ).status,
    ).toBe(400);
  });

  it("rejects incompatible escrow versions before mutation", async () => {
    mocks.requireCurrent.mockRejectedValueOnce(
      Object.assign(new Error("Unsupported legacy ABI"), { status: 409 }),
    );
    expect(
      (
        await join(
          request(`/${tournamentId}/join`, {
            playerAddress: players[0],
            name: "Player 1",
            contactNumber: "+1234567890",
            email: "player@gmail.com",
          }),
          ctx,
        )
      ).status,
    ).toBe(409);
  });

  it("rejects signed network and contract mismatches", async () => {
    mocks.validate.mockImplementationOnce(() => {
      throw new EscrowSdkError("NETWORK_MISMATCH", "Wrong network");
    });
    expect(
      (await deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx))
        .status,
    ).toBe(400);
    mocks.prepared.mockRejectedValueOnce(new EscrowSdkError("INVALID_INPUT", "Wrong contract"));
    expect(
      (await deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx))
        .status,
    ).toBe(400);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("requires an app session and keeps deployment scoped to its owner", async () => {
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthError("Login required", 401));
    expect((await create(request("", {}))).status).toBe(401);
    mocks.userId = "other";
    expect((await deployOrSubmit(request(`/${tournamentId}/submit`, signed), ctx)).status).toBe(
      403,
    );
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("submits a wallet-signed join without an app session or a trusted client-IP header", async () => {
    const joined = await deployOrSubmit(
      request(
        `/${tournamentId}/submit`,
        { ...signed, intent: "join" },
        {
          "x-forwarded-for": "203.0.113.10",
        },
      ),
      ctx,
    );
    expect(joined.status).toBe(200);
    expect(requireUser).not.toHaveBeenCalled();
    expect(rateLimit).toHaveBeenCalledWith(`submit:${tournamentId}`, {
      limit: 30,
      windowSec: 60,
    });
    expect(mocks.validate).toHaveBeenCalledOnce();
    expect(mocks.participantUpsert).toHaveBeenCalledOnce();
  });

  it.each(["deploy", "cancel"] as const)(
    "requires an app session for %s submission",
    async (intent) => {
      vi.mocked(requireUser).mockRejectedValueOnce(new AuthError("Authentication required", 401));
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent }),
        ctx,
      );
      expect(response.status).toBe(401);
      expect(mocks.submit).not.toHaveBeenCalled();
    },
  );

  it.each(["finalize", "claim_refund"] as const)(
    "submits a wallet-signed %s without an app session",
    async (intent) => {
      const response = await deployOrSubmit(
        request(`/${tournamentId}/submit`, { ...signed, intent }),
        ctx,
      );
      expect(response.status).toBe(200);
      expect(requireUser).not.toHaveBeenCalled();
      expect(mocks.validate).toHaveBeenCalledOnce();
    },
  );

  it("rejects oversized submit bodies before authentication or submission", async () => {
    const response = await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...signed, signedXdr: "A".repeat(16_384) }),
      ctx,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { message: "Request body too large" } });
    expect(requireUser).not.toHaveBeenCalled();
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("scopes public join idempotency to the signed transaction", async () => {
    await deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx);
    await deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx);
    await deployOrSubmit(
      request(`/${tournamentId}/submit`, { signedXdr: "AAAAAgAAAAB=", intent: "join" }),
      ctx,
    );
    const keys = vi.mocked(withIdempotency).mock.calls.map(([key]) => key);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("scopes public referee finalization idempotency to the signed transaction", async () => {
    const body = { ...signed, intent: "finalize" };
    await deployOrSubmit(request(`/${tournamentId}/submit`, body), ctx);
    await deployOrSubmit(request(`/${tournamentId}/submit`, body), ctx);
    await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...body, signedXdr: "AAAAAgAAAAB=" }),
      ctx,
    );
    const keys = vi.mocked(withIdempotency).mock.calls.map(([key]) => key);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[0]).toContain(`${tournamentId}:finalize:`);
  });

  it("scopes public refund claim idempotency to the signed transaction", async () => {
    const body = { ...signed, intent: "claim_refund" };
    await deployOrSubmit(request(`/${tournamentId}/submit`, body), ctx);
    await deployOrSubmit(request(`/${tournamentId}/submit`, body), ctx);
    await deployOrSubmit(
      request(`/${tournamentId}/submit`, { ...body, signedXdr: "AAAAAgAAAAB=" }),
      ctx,
    );
    const keys = vi.mocked(withIdempotency).mock.calls.map(([key]) => key);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[0]).toContain(`${tournamentId}:claim_refund:`);
  });

  it("scopes non-deployment idempotency results to the user and intent", async () => {
    const body = { ...signed, intent: "cancel" };
    await deployOrSubmit(request(`/${tournamentId}/submit`, body), ctx);
    mocks.userId = "other";
    await deployOrSubmit(request(`/${tournamentId}/submit`, body), ctx);
    expect(vi.mocked(withIdempotency).mock.calls.map(([key]) => key)).toEqual([
      `${tournamentId}:owner:cancel:key`,
      `${tournamentId}:other:cancel:key`,
    ]);
  });

  it("does not expose an unsafe on-chain deadline as an imprecise number", async () => {
    const safe = await detail(new Request(`http://localhost/tournaments/${tournamentId}`), ctx);
    expect((await safe.json()).data.settlementDeadline).toBe(1_800_000_000);
    mocks.readTournament.mockResolvedValueOnce({
      settlement_deadline: BigInt(Number.MAX_SAFE_INTEGER) + 1n,
    });
    const unsafe = await detail(new Request(`http://localhost/tournaments/${tournamentId}`), ctx);
    expect(await unsafe.json()).toMatchObject({
      data: { settlementDeadline: null, contractVersion: "UNAVAILABLE" },
    });
  });

  const guardedRoutes = [
    [
      "submit",
      () => deployOrSubmit(request(`/${tournamentId}/submit`, { ...signed, intent: "join" }), ctx),
    ],
    [
      "join",
      () =>
        join(
          request(`/${tournamentId}/join`, {
            playerAddress: players[0],
            name: "Player 1",
            contactNumber: "+1234567890",
            email: "player@gmail.com",
          }),
          ctx,
        ),
    ],
    [
      "finalize",
      () =>
        finalize(
          request(
            `/${tournamentId}/finalize`,
            { winners: [players[0]] },
            { "x-wallet-address": referee },
          ),
          ctx,
        ),
    ],
  ] as const;

  it.each(guardedRoutes)("returns 403 for %s CSRF failures", async (_name, run) => {
    vi.mocked(assertSameOrigin).mockImplementationOnce(() => {
      throw new CsrfError();
    });
    const response = await run();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "CSRF_VIOLATION" } });
  });

  it.each(guardedRoutes)("returns 429 for rate-limited %s requests", async (_name, run) => {
    vi.mocked(rateLimit).mockResolvedValueOnce({ ok: false, remaining: 0 } as never);
    const response = await run();
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: "TOO_MANY_REQUESTS" },
    });
  });

  it.each(guardedRoutes)("returns 404 for missing %s tournaments", async (_name, run) => {
    mocks.row = null;
    const response = await run();
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("rejects finalize without a wallet address", async () => {
    const response = await finalize(
      request(`/${tournamentId}/finalize`, { winners: [players[0]] }),
      ctx,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
  });

  it.each([
    ["submit", deployOrSubmit],
    ["join", join],
    ["finalize", finalize],
  ] as const)("rejects malformed JSON for %s", async (name, route) => {
    const response = await route(
      new Request(`http://localhost:3000/api/tournaments/${tournamentId}/${name}`, {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "idempotency-key": "key",
          "x-wallet-address": referee,
        },
        body: "{",
      }) as never,
      ctx,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
  });
});
