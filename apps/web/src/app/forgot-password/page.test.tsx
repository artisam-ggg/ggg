import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
import ForgotPasswordPage from "./page";

const GENERIC =
  "If that account has a verified email, we've sent it a reset link. Check your inbox and spam folder. The link expires in 30 minutes.";
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => vi.resetAllMocks());

describe("/forgot-password (#433)", () => {
  it("posts the username or email and shows the generic confirmation", async () => {
    mockFetch.mockReturnValue(json(200, { ok: true, data: { message: GENERIC } }));
    render(<ForgotPasswordPage />);
    await userEvent.type(screen.getByLabelText(/username or email/i), "org_1");
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(GENERIC);
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/auth/password-reset/request",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ identifier: "org_1" }) }),
    );
    expect(screen.getByRole("link", { name: /back to sign in/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("explains that recovery needs a verified email", () => {
    render(<ForgotPasswordPage />);
    expect(screen.getByText(/verified email/i)).toBeInTheDocument();
  });

  it("asks for input before calling the API", async () => {
    render(<ForgotPasswordPage />);
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/enter your username or email/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows the throttle message from the server", async () => {
    mockFetch.mockReturnValue(
      json(429, {
        ok: false,
        error: {
          code: "TOO_MANY_REQUESTS",
          message: "Too many requests. Please wait before trying again.",
        },
      }),
    );
    render(<ForgotPasswordPage />);
    await userEvent.type(screen.getByLabelText(/username or email/i), "org_1");
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many requests/i);
  });

  it("handles a network failure", async () => {
    mockFetch.mockRejectedValue(new TypeError("offline"));
    render(<ForgotPasswordPage />);
    await userEvent.type(screen.getByLabelText(/username or email/i), "org_1");
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/check your connection/i),
    );
  });
});
