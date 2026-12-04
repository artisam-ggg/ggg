import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockFetch = vi.hoisted(() => vi.fn());
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.ComponentPropsWithoutRef<"a"> & { children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.stubGlobal("fetch", mockFetch);
import ResetPasswordPage from "./page";

const token = "a".repeat(64);
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

async function fill(password: string, confirm = password) {
  await userEvent.type(screen.getByLabelText(/^new password$/i), password);
  await userEvent.type(screen.getByLabelText(/confirm new password/i), confirm);
  await userEvent.click(screen.getByRole("button", { name: /reset password/i }));
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", `/reset-password#token=${token}`);
});
afterEach(() => window.history.replaceState(null, "", "/"));

describe("/reset-password (#433)", () => {
  it("takes the token from the link and removes it from the address bar", async () => {
    render(<ResetPasswordPage />);
    expect(await screen.findByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });

  it("keeps the token under React Strict Mode's double effect", async () => {
    render(
      <React.StrictMode>
        <ResetPasswordPage />
      </React.StrictMode>,
    );
    expect(await screen.findByLabelText(/^new password$/i)).toBeInTheDocument();
  });

  it("resets the password and tells the user every session was signed out", async () => {
    mockFetch.mockReturnValue(json(200, { ok: true, data: { reset: true } }));
    render(<ResetPasswordPage />);
    await fill("brand-new-password");
    expect(await screen.findByRole("status")).toHaveTextContent(/signed out everywhere/i);
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/auth/password-reset/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ token, password: "brand-new-password" }),
      }),
    );
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
  });

  it("applies the password policy before calling the API", async () => {
    render(<ResetPasswordPage />);
    await fill("short");
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 10 characters/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("requires the two passwords to match", async () => {
    render(<ResetPasswordPage />);
    await fill("brand-new-password", "brand-new-passw0rd");
    expect(await screen.findByRole("alert")).toHaveTextContent(/don't match/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("offers a new link when the token is expired or used", async () => {
    mockFetch.mockReturnValue(
      json(400, {
        ok: false,
        error: {
          code: "INVALID_RESET_TOKEN",
          message: "This reset link is invalid, expired or already used. Request a new one.",
        },
      }),
    );
    render(<ResetPasswordPage />);
    await fill("brand-new-password");
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired or already used/i);
    expect(screen.getByRole("link", { name: /request a new link/i })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("shows an invalid-link state when the link has no token", async () => {
    window.history.replaceState(null, "", "/reset-password");
    render(<ResetPasswordPage />);
    expect(await screen.findByText(/link is invalid/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^new password$/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /request a new link/i })).toBeInTheDocument();
  });
});
