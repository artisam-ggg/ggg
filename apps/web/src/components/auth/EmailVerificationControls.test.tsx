import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmailVerificationControls } from "./EmailVerificationControls";

const challengeId = "77ef88a5-e9ca-4e99-b4aa-cddfac73e010";
const proof = {
  email: "player@gmail.com",
  token: "b".repeat(64),
  expiresAt: "2099-01-01T00:00:00.000Z",
};
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: true, data: { challengeId, resendAfter: 60 } }))
    .mockResolvedValueOnce(Response.json({ ok: true, data: proof }));
  vi.stubGlobal("fetch", fetchMock);
});

describe("EmailVerificationControls", () => {
  it("requires Gmail before sending a code", () => {
    render(
      <EmailVerificationControls
        email="player@example.com"
        purpose="signup"
        onVerified={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Send verification code" })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("verifies a code and passes an opaque proof to the parent", async () => {
    const verified = vi.fn();
    render(
      <EmailVerificationControls email="player@gmail.com" purpose="signup" onVerified={verified} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    const input = await screen.findByLabelText("Verification code");
    expect(verified).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("button", { name: /Resend code in/ })).toBeDisabled();
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await waitFor(() => expect(verified).toHaveBeenLastCalledWith(proof));
    expect(screen.getByText("Gmail address verified")).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1].body)).toEqual({ challengeId, code: "123456" });
  });

  it("includes the tournament and wallet in a player challenge", async () => {
    render(
      <EmailVerificationControls
        email="player@gmail.com"
        purpose="join"
        tournamentId="t1"
        playerAddress="GPLAYER"
        onVerified={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    await screen.findByLabelText("Verification code");
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      email: "player@gmail.com",
      purpose: "join",
      tournamentId: "t1",
      playerAddress: "GPLAYER",
    });
  });

  it("surfaces delivery errors without claiming verification", async () => {
    fetchMock.mockReset().mockResolvedValue(
      Response.json(
        {
          ok: false,
          error: {
            code: "EMAIL_DELIVERY_FAILED",
            message: "Could not send your verification email.",
          },
        },
        { status: 503 },
      ),
    );
    const verified = vi.fn();
    render(
      <EmailVerificationControls email="player@gmail.com" purpose="signup" onVerified={verified} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not send/);
    expect(verified).toHaveBeenCalledWith(null);
    expect(verified).not.toHaveBeenCalledWith(
      expect.objectContaining({ token: expect.any(String) }),
    );
  });

  it("does not accept a proof for a different Gmail address", async () => {
    fetchMock
      .mockReset()
      .mockResolvedValueOnce(Response.json({ ok: true, data: { challengeId, resendAfter: 60 } }))
      .mockResolvedValueOnce(
        Response.json({ ok: true, data: { ...proof, email: "other@gmail.com" } }),
      );
    const verified = vi.fn();
    render(
      <EmailVerificationControls email="player@gmail.com" purpose="signup" onVerified={verified} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    fireEvent.change(await screen.findByLabelText("Verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/does not match/);
    expect(verified).toHaveBeenLastCalledWith(null);
  });

  it("aborts a pending request when the email controls are replaced", async () => {
    fetchMock.mockReset().mockReturnValue(new Promise(() => {}));
    const verified = vi.fn();
    const { unmount } = render(
      <EmailVerificationControls email="player@gmail.com" purpose="signup" onVerified={verified} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    const signal = fetchMock.mock.calls[0]?.[1].signal as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
    expect(verified).toHaveBeenCalledWith(null);
  });

  it("shows the resend countdown when the server throttles a send (#432)", async () => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "Too many requests. Please wait before trying again.",
          },
        },
        { status: 429 },
      ),
    );
    render(
      <EmailVerificationControls email="player@gmail.com" purpose="signup" onVerified={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests");
    expect(screen.getByRole("button", { name: /Resend code in 30s/ })).toBeDisabled();
  });
});
