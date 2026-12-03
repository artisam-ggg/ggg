import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
import { OrganizerEmailSettings } from "./OrganizerEmailSettings";

const challengeId = "77ef88a5-e9ca-4e99-b4aa-cddfac73e010";
const proof = {
  email: "org@gmail.com",
  token: "b".repeat(64),
  expiresAt: "2099-01-01T00:00:00.000Z",
};
let fetchMock: ReturnType<typeof vi.fn>;

async function verify(address: string) {
  fireEvent.change(screen.getByLabelText(/Gmail address/), { target: { value: address } });
  fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
  fireEvent.change(await screen.findByLabelText("Verification code"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
}

beforeEach(() => {
  refresh.mockReset();
  fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: true, data: { challengeId, resendAfter: 60 } }))
    .mockResolvedValueOnce(Response.json({ ok: true, data: proof }))
    .mockResolvedValueOnce(
      Response.json({
        ok: true,
        data: { email: "org@gmail.com", emailVerifiedAt: "2026-12-05T00:00:00.000Z" },
      }),
    );
  vi.stubGlobal("fetch", fetchMock);
});

describe("OrganizerEmailSettings (#432)", () => {
  it("enrolls an existing organizer with no email after verifying the code", async () => {
    render(<OrganizerEmailSettings email={null} emailVerifiedAt={null} />);
    expect(screen.getByText(/can't reset your password yourself/)).toBeInTheDocument();
    await verify("org@gmail.com");
    await waitFor(() => expect(screen.getByText("Email saved.")).toBeInTheDocument());
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      email: "org@gmail.com",
      purpose: "organizer-enrollment",
    });
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/auth/me/email");
    expect(JSON.parse(fetchMock.mock.calls[2]?.[1].body)).toEqual({
      email: "org@gmail.com",
      emailVerificationToken: proof.token,
    });
    expect(screen.getByText("org@gmail.com")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("requires re-verification of the new address to change email", async () => {
    render(
      <OrganizerEmailSettings email="old@gmail.com" emailVerifiedAt="2026-12-01T00:00:00.000Z" />,
    );
    expect(screen.queryByLabelText(/Gmail address/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    expect(screen.getByRole("button", { name: "Send verification code" })).toBeDisabled();
    await verify("org@gmail.com");
    await waitFor(() => expect(screen.getByText("org@gmail.com")).toBeInTheDocument());
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body).email).toBe("org@gmail.com");
  });

  it("shows the server's generic error when the address can't be saved", async () => {
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(Response.json({ ok: true, data: { challengeId, resendAfter: 60 } }))
      .mockResolvedValueOnce(Response.json({ ok: true, data: proof }))
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, error: { code: "EMAIL_UNAVAILABLE", message: "Try a different address." } },
          { status: 409 },
        ),
      );
    render(<OrganizerEmailSettings email={null} emailVerifiedAt={null} />);
    await verify("org@gmail.com");
    expect(await screen.findByRole("alert")).toHaveTextContent("Try a different address.");
    expect(refresh).not.toHaveBeenCalled();
  });
});
