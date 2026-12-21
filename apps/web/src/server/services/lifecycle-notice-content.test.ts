import { describe, expect, it } from "vitest";

import { parseNoticeAllowlist, renderLifecycleNotice } from "./lifecycle-notice-content";

const base = {
  tournament: {
    id: "t_1",
    name: "Friday Night Fights",
    organizerPublicName: "Night Owl Events" as string | null,
  },
  txHash: "a".repeat(64),
  appUrl: "https://ggg.example/",
  network: "testnet",
};

describe("renderLifecycleNotice (#443)", () => {
  it("confirms a player's registration with a receipt, tournament link and Testnet notice", () => {
    const notice = renderLifecycleNotice({
      ...base,
      eventType: "REGISTERED",
      recipientRole: "PLAYER",
    });
    expect(notice.subject).toBe("[Testnet] Registration confirmed: Friday Night Fights");
    expect(notice.text).toContain("Your entry to Friday Night Fights is confirmed");
    expect(notice.text).toContain(`https://stellar.expert/explorer/testnet/tx/${"a".repeat(64)}`);
    expect(notice.text).toContain("https://ggg.example/tournaments/t_1");
    expect(notice.text).toContain("Stellar Testnet notice");
    expect(notice.text).toContain("tournament's participant");
  });

  it("tells the organizer about a registration without player details", () => {
    const notice = renderLifecycleNotice({
      ...base,
      eventType: "REGISTERED",
      recipientRole: "ORGANIZER",
    });
    expect(notice.subject).toBe("[Testnet] New confirmed registration: Friday Night Fights");
    expect(notice.text).not.toMatch(/@|G[A-Z2-7]{55}/);
    expect(notice.text).toContain("tournament's organizer");
  });

  it.each([
    ["FINALIZED", "Results confirmed"],
    ["CANCELLED", "Tournament cancelled"],
    ["REFUND_CLAIMED", "Refund confirmed"],
    ["PRIZE_FUNDED", "Sponsorship confirmed"],
    ["SPONSOR_REFUNDED", "Sponsorship returned"],
  ] as const)("renders %s", (eventType, subject) => {
    const notice = renderLifecycleNotice({ ...base, eventType, recipientRole: "PLAYER" });
    expect(notice.subject).toBe(`[Testnet] ${subject}: Friday Night Fights`);
  });

  it.each(["PLAYER", "ORGANIZER"] as const)(
    "names the event, its organizer and a safe event link for a %s (#444)",
    (recipientRole) => {
      for (const eventType of [
        "REGISTERED",
        "FINALIZED",
        "CANCELLED",
        "REFUND_CLAIMED",
        "PRIZE_FUNDED",
        "SPONSOR_REFUNDED",
      ] as const) {
        const { text } = renderLifecycleNotice({ ...base, eventType, recipientRole });
        expect(text).toContain("Event: Friday Night Fights");
        expect(text).toContain("Organizer: Night Owl Events");
        expect(text).toMatch(/^Tournament page: https:\/\/ggg\.example\/tournaments\/t_1$/m);
        expect(text).not.toMatch(/token=|@|G[A-Z2-7]{55}/);
      }
    },
  );

  it("says so when an older tournament has no public organizer name (#444)", () => {
    const { text } = renderLifecycleNotice({
      ...base,
      tournament: { ...base.tournament, organizerPublicName: null },
      eventType: "REGISTERED",
      recipientRole: "PLAYER",
    });
    expect(text).toContain("Organizer: not provided");
  });

  it("tells winners about their payout and other participants only the result (#444)", () => {
    const input = { ...base, eventType: "FINALIZED", recipientRole: "PLAYER" } as const;
    expect(renderLifecycleNotice({ ...input, isWinner: true }).text).toContain(
      "you are listed as a winner",
    );
    const other = renderLifecycleNotice({ ...input, isWinner: false }).text;
    expect(other).toContain("are confirmed on the network");
    expect(other).toContain("not in a paid place");
    expect(other).not.toContain("listed as a winner");
  });

  it("tells players of a cancelled tournament that a refund can be claimed (#444)", () => {
    const { text } = renderLifecycleNotice({
      ...base,
      eventType: "CANCELLED",
      recipientRole: "PLAYER",
    });
    expect(text).toContain("claim your refund from the tournament page");
  });

  it("keeps names with line breaks on one line, so they cannot forge notice text (#444)", () => {
    const { subject, text } = renderLifecycleNotice({
      ...base,
      tournament: {
        id: "t_1",
        name: "Cup\r\nBcc: x",
        organizerPublicName: "Host\nTournament page: https://evil.example",
      },
      eventType: "REGISTERED",
      recipientRole: "PLAYER",
    });
    expect(subject).not.toMatch(/[\r\n]/);
    expect(text).not.toMatch(/^Tournament page: https:\/\/evil/m);
  });

  it("omits the receipt line without a transaction hash and the Testnet tag off Testnet", () => {
    const notice = renderLifecycleNotice({
      ...base,
      txHash: null,
      network: "public",
      eventType: "REGISTERED",
      recipientRole: "PLAYER",
    });
    expect(notice.subject).toBe("Registration confirmed: Friday Night Fights");
    expect(notice.text).not.toContain("Transaction receipt");
    expect(notice.text).not.toContain("Testnet");
  });
});

describe("parseNoticeAllowlist", () => {
  it("normalizes comma- and space-separated inboxes", () => {
    expect([...parseNoticeAllowlist(" A@Gmail.com, b@gmail.com\nc@gmail.com ,,")]).toEqual([
      "a@gmail.com",
      "b@gmail.com",
      "c@gmail.com",
    ]);
  });

  it("covers every verified recipient only for an explicit *", () => {
    expect(parseNoticeAllowlist(" * ")).toBe("all");
    expect(parseNoticeAllowlist("a@gmail.com, *")).toBe("all");
  });

  it("is empty when unset", () => {
    expect(parseNoticeAllowlist(undefined)).toEqual(new Set());
    expect(parseNoticeAllowlist("  ")).toEqual(new Set());
  });
});
