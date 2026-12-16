import { describe, expect, it } from "vitest";

import { parseNoticeAllowlist, renderLifecycleNotice } from "./lifecycle-notice-content";

const base = {
  tournament: { id: "t_1", name: "Friday Night Fights" },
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

  it("is empty when unset", () => {
    expect(parseNoticeAllowlist(undefined).size).toBe(0);
    expect(parseNoticeAllowlist("  ").size).toBe(0);
  });
});
