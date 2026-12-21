import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), updateMany: vi.fn() }));
vi.mock("@/lib/db", () => ({
  prisma: {
    emailDelivery: { create: mocks.create, update: mocks.update, updateMany: mocks.updateMany },
  },
}));
import { deliverEmail, recordEmailReceipt } from "./email-delivery";
import { emailErrorCode } from "./email-delivery-core";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.create.mockResolvedValue({ id: "delivery-1" });
  mocks.update.mockResolvedValue({});
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("deliverEmail", () => {
  it("records a pending delivery before sending, then provider acceptance", async () => {
    const send = vi.fn(async () => {
      expect(mocks.create).toHaveBeenCalledTimes(1);
      return { accepted: ["player@gmail.com"], messageId: "<m1@gmail.com>" };
    });

    const result = await deliverEmail({
      kind: "VERIFICATION",
      recipient: "Player@Gmail.com",
      send,
    });

    expect(result).toEqual({ deliveryId: "delivery-1", providerMessageId: "<m1@gmail.com>" });
    expect(mocks.create).toHaveBeenCalledWith({
      data: { kind: "VERIFICATION", recipient: "player@gmail.com", status: "PENDING" },
      select: { id: true },
    });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "delivery-1" },
      data: {
        status: "ACCEPTED",
        providerMessageId: "<m1@gmail.com>",
        acceptedAt: expect.any(Date),
      },
    });
  });

  it("never records acceptance as receipt", async () => {
    await deliverEmail({
      kind: "VERIFICATION",
      recipient: "player@gmail.com",
      send: async () => ({ accepted: ["player@gmail.com"] }),
    });
    expect(JSON.stringify(mocks.update.mock.calls)).not.toContain("receivedAt");
  });

  it("marks a provider rejection as failed and throws", async () => {
    await expect(
      deliverEmail({
        kind: "VERIFICATION",
        recipient: "player@gmail.com",
        send: async () => ({ accepted: [] }),
      }),
    ).rejects.toThrow(/not accepted/);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "delivery-1" },
      data: { status: "FAILED", errorCode: "NOT_ACCEPTED" },
    });
  });

  it("marks a transport error as failed without storing provider error text", async () => {
    const send = async () => {
      throw new Error("535 auth failed for sender@gmail.com password=secret");
    };
    await expect(
      deliverEmail({ kind: "VERIFICATION", recipient: "player@gmail.com", send }),
    ).rejects.toThrow(/auth failed/);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "delivery-1" },
      data: { status: "FAILED", errorCode: "SEND_ERROR" },
    });
    expect(JSON.stringify(mocks.update.mock.calls)).not.toContain("secret");
  });

  it("does not report an accepted email as failed when the status write fails", async () => {
    mocks.update.mockRejectedValue(new Error("database unavailable"));
    const result = await deliverEmail({
      kind: "VERIFICATION",
      recipient: "player@gmail.com",
      send: async () => ({ accepted: ["player@gmail.com"], messageId: "<m2>" }),
    });
    expect(result.providerMessageId).toBe("<m2>");
  });

  it("links the delivery to its owner before the provider is called", async () => {
    const order: string[] = [];
    await deliverEmail({
      kind: "NOTICE",
      recipient: "player@gmail.com",
      onRecorded: async (id) => void order.push(`linked ${id}`),
      send: async () => {
        order.push("sent");
        return { accepted: ["player@gmail.com"] };
      },
    });
    expect(order).toEqual(["linked delivery-1", "sent"]);
  });

  it("does not send when the pending record cannot be written", async () => {
    mocks.create.mockRejectedValue(new Error("database unavailable"));
    const send = vi.fn();
    await expect(
      deliverEmail({ kind: "VERIFICATION", recipient: "player@gmail.com", send }),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("emailErrorCode", () => {
  const smtp = (fields: object) => Object.assign(new Error("550 private@gmail.com"), fields);
  it.each([
    [{ code: "EENVELOPE", command: "RCPT TO", responseCode: 550 }, "RECIPIENT_REJECTED"],
    [{ code: "EENVELOPE", command: "RCPT TO", responseCode: 451 }, "SEND_ERROR"],
    [{ code: "EENVELOPE", command: "MAIL FROM", responseCode: 550 }, "SEND_ERROR"],
    [{ code: "EAUTH", responseCode: 535 }, "AUTH_FAILED"],
    [{ code: "ETIMEDOUT" }, "CONNECTION_FAILED"],
    [{ code: "ECONNECTION" }, "CONNECTION_FAILED"],
    [{}, "SEND_ERROR"],
  ])("maps %j to the fixed code %s", (fields, code) => {
    expect(emailErrorCode(smtp(fields))).toBe(code);
  });
});

describe("recordEmailReceipt", () => {
  it("records observed receipt only for accepted deliveries", async () => {
    const at = new Date("2026-12-02T08:00:00Z");
    await expect(recordEmailReceipt("delivery-1", at)).resolves.toBe(true);
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "delivery-1", status: "ACCEPTED", receivedAt: null },
      data: { receivedAt: at },
    });
  });

  it("reports false when no accepted, unreceived delivery matches", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(recordEmailReceipt("missing")).resolves.toBe(false);
  });
});
