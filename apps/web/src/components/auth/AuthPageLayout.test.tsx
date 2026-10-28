import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth-guards";
import { AuthPageLayout } from "./AuthPageLayout";

vi.mock("@/lib/auth-guards", () => ({ getCurrentUser: vi.fn() }));

describe("AuthPageLayout", () => {
  it("shows the auth form when there is no valid session", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);
    render(await AuthPageLayout({ children: <form aria-label="Sign in" /> }));
    expect(screen.getByRole("form", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText(/already signed in/i)).not.toBeInTheDocument();
  });

  it.each([
    ["ORGANIZER", "/tournaments"],
    ["ADMIN", "/admin"],
  ] as const)("acknowledges an existing %s session", async (role, destination) => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce({ id: "1", username: "alice", role });
    render(await AuthPageLayout({ children: <form aria-label="Sign in" /> }));
    expect(screen.getByRole("heading")).toHaveTextContent("You're already signed in");
    expect(screen.getByText(/welcome back, alice/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to dashboard" })).toHaveAttribute(
      "href",
      destination,
    );
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });
});
