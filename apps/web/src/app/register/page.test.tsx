import { render as rtlRender, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";

// Hoist mocks so they're available before module imports
const { mockSignIn, mockPush, mockFetch, mockIdentify, mockCapture } = vi.hoisted(() => {
  return {
    mockSignIn: vi.fn(),
    mockPush: vi.fn(),
    mockFetch: vi.fn(),
    mockIdentify: vi.fn(),
    mockCapture: vi.fn(),
  };
});

vi.mock("next-auth/react", () => ({
  signIn: mockSignIn,
}));

vi.mock("posthog-js", () => ({
  default: { identify: mockIdentify, capture: mockCapture },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.stubGlobal("fetch", mockFetch);

import RegisterPage from "./page";
import { AuthFeedbackProvider } from "@/components/auth/AuthFeedbackProvider";

function render(ui: React.ReactElement) {
  return rtlRender(ui, { wrapper: AuthFeedbackProvider });
}

vi.mock("@/components/auth/EmailVerificationControls", () => ({
  EmailVerificationControls: ({
    email,
    onVerified,
  }: {
    email: string;
    onVerified: (proof: { email: string; token: string; expiresAt: string }) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onVerified({ email, token: "a".repeat(64), expiresAt: "2099-01-01T00:00:00.000Z" })
      }
    >
      Verify test Gmail
    </button>
  ),
}));

function renderVerifiedPage() {
  render(<RegisterPage />);
  fireEvent.change(screen.getByLabelText(/gmail address/i), {
    target: { value: "organizer@gmail.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify test Gmail" }));
}

describe("/register page", () => {
  it("requires email verification before posting a signup", async () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "securepassword" } });
    fireEvent.change(screen.getByLabelText(/gmail address/i), {
      target: { value: "organizer@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Verify your Gmail/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("revokes the proof when the signup email changes", async () => {
    renderVerifiedPage();
    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "securepassword" } });
    fireEvent.change(screen.getByLabelText(/gmail address/i), {
      target: { value: "other@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Verify your Gmail/);
    expect(mockFetch).not.toHaveBeenCalled();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
  });

  it("renders heading, username + password inputs, and submit button", () => {
    renderVerifiedPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Create account");
    expect(screen.getByText("Username", { selector: "label" })).toHaveClass(
      "text-sm",
      "font-medium",
    );
    expect(screen.getByText("Username", { selector: "label" })).not.toHaveClass("label-caps");
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
  });

  it("password field is type=password", () => {
    renderVerifiedPage();
    expect(screen.getByLabelText(/password/i)).toHaveAttribute("type", "password");
  });

  it("shows a link to /login", () => {
    renderVerifiedPage();
    const link = screen.getByRole("link", { name: /sign in/i });
    expect(link).toHaveAttribute("href", "/login");
  });

  it("shows field-level validation error for short username without calling fetch", async () => {
    renderVerifiedPage();

    await userEvent.type(screen.getByLabelText(/username/i), "ab");
    await userEvent.type(screen.getByLabelText(/password/i), "validpassword123");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/at least 3/i);
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows field-level validation error for short password without calling fetch", async () => {
    renderVerifiedPage();

    await userEvent.type(screen.getByLabelText(/username/i), "validuser");
    await userEvent.type(screen.getByLabelText(/password/i), "short");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/at least 10/i);
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/auth/register with correct JSON on valid submit", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "1", username: "alice" } }),
    });
    mockSignIn.mockResolvedValueOnce({ ok: true, error: null });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "alice",
          password: "securepassword",
          email: "organizer@gmail.com",
          emailVerificationToken: "a".repeat(64),
        }),
      });
    });
  });

  it("auto-logins via signIn after successful registration", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "1", username: "alice" } }),
    });
    mockSignIn.mockResolvedValueOnce({ ok: true, error: null });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith("credentials", {
        username: "alice",
        password: "securepassword",
        redirect: false,
      });
    });
    // signIn called exactly once — not leaking credentials elsewhere
    expect(mockSignIn).toHaveBeenCalledOnce();
  });

  it("shows error when register API returns ok:false", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, error: "CONFLICT" }),
    });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/could not create account/i);
    });
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("shows conflict error when register API returns HTTP 200 with body {ok:false, error:'CONFLICT'}", async () => {
    // This exercises the normal conflict path: HTTP 200 but body ok:false (username taken)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: false, error: "CONFLICT" }),
    });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/could not create account/i);
    });
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("tells the user their Gmail already has an account and asks to verify a different one", async () => {
    const message =
      "This Gmail address is already used by another account. Sign in instead, or use a different Gmail address.";
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, error: { code: "EMAIL_ALREADY_REGISTERED", message } }),
    });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
    expect(screen.queryByText(/different username/i)).not.toBeInTheDocument();
    // The proof is dropped: submitting again asks for a (different) verified Gmail.
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/verify your gmail address/i),
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("shows a taken username under the username field and keeps the Gmail verification", async () => {
    const message = "That username is already taken. Choose a different username.";
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, error: { code: "USERNAME_TAKEN", message } }),
    });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText(message)).toHaveAttribute("id", "username-error");
    expect(screen.getByLabelText(/username/i)).toHaveAttribute(
      "aria-describedby",
      "username-error",
    );
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "u1", username: "alice2" } }),
    });
    mockSignIn.mockResolvedValueOnce({ ok: true });
    await userEvent.type(screen.getByLabelText(/username/i), "2");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockFetch.mock.calls[1]![1].body as string)).toMatchObject({
      username: "alice2",
      emailVerificationToken: "a".repeat(64),
    });
  });

  it("redirects to /tournaments on successful register + auto-login", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "1", username: "alice" } }),
    });
    mockSignIn.mockResolvedValueOnce({ ok: true, error: null });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/tournaments");
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Account created successfully. You're now signed in!",
    );
    expect(screen.getByRole("button", { name: /account created. continuing/i })).toBeDisabled();
    fireEvent.submit(screen.getByLabelText(/username/i).closest("form")!);
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it("identifies and captures a successful consented registration", async () => {
    localStorage.setItem("ggg_cookie_consent", "accepted");
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "user-1", username: "alice" } }),
    });
    mockSignIn.mockResolvedValueOnce({ ok: true, error: null });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(mockIdentify).toHaveBeenCalledWith("user-1", {
        username: "alice",
        role: "ORGANIZER",
      });
      expect(mockCapture).toHaveBeenCalledWith("user_registered", { role: "ORGANIZER" });
    });
  });

  it("redirects to /login when registration succeeds but auto-login fails", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "1", username: "alice" } }),
    });
    mockSignIn.mockResolvedValueOnce({ ok: false, error: "CredentialsSignin" });

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/login");
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Account created successfully. Please sign in to continue.",
    );
  });

  it("confirms account creation while auto-login is pending", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "1", username: "alice" } }),
    });
    mockSignIn.mockImplementationOnce(() => new Promise(() => {}));
    renderVerifiedPage();
    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "securepassword" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Account created successfully. Signing you in…",
      ),
    );
    expect(screen.getByRole("button", { name: /account created. continuing/i })).toBeDisabled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("preserves signup success when auto-login throws a network error", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { id: "1", username: "alice" } }),
    });
    mockSignIn.mockRejectedValueOnce(new Error("Network error"));
    renderVerifiedPage();
    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "securepassword" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/login"));
    expect(screen.getByRole("status")).toHaveTextContent(
      /account created successfully. please sign in/i,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("disables the submit button while pending", async () => {
    // Never resolves — keeps the button disabled
    mockFetch.mockImplementationOnce(() => new Promise(() => {}));

    renderVerifiedPage();
    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "securepassword");
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /creating account/i })).toBeDisabled();
    });
  });

  it("submit button has label-caps class", () => {
    renderVerifiedPage();
    expect(screen.getByRole("button", { name: /create account/i })).toHaveClass("label-caps");
  });

  it("submit button has bg-primary class", () => {
    renderVerifiedPage();
    expect(screen.getByRole("button", { name: /create account/i })).toHaveClass("bg-primary");
  });
});
