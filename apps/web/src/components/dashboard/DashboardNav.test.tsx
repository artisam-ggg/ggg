import { render, screen } from "@testing-library/react";
import { beforeEach, describe, it, expect, vi } from "vitest";

const { mockGetCurrentUser, mockEmailStatus } = vi.hoisted(() => ({
  mockGetCurrentUser: vi.fn(),
  mockEmailStatus: vi.fn(),
}));

vi.mock("@/server/services/organizer-email", () => ({
  getOrganizerEmailStatus: mockEmailStatus,
}));

vi.mock("@/components/account/OrganizerEmailPrompt", () => ({
  OrganizerEmailPrompt: () => <div data-testid="email-prompt" />,
}));

vi.mock("@/lib/auth-guards", () => ({
  getCurrentUser: mockGetCurrentUser,
}));

vi.mock("@/components/ui/LogoutButton", () => ({
  LogoutButton: () => <button data-testid="logout-button">Logout</button>,
}));

import { DashboardNav } from "./DashboardNav";

beforeEach(() => {
  mockEmailStatus.mockResolvedValue({
    email: "org@gmail.com",
    emailVerifiedAt: "2026-12-01T00:00:00.000Z",
  });
});

describe("DashboardNav", () => {
  it("keeps private dashboard links out of shared navigation, including for ADMIN", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u1", username: "admin", role: "ADMIN" });

    render(await DashboardNav());

    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tournaments" })).toBeInTheDocument();
    expect(screen.getByTestId("logout-button")).toBeInTheDocument();
  });

  it("renders only Tournaments link for ORGANIZER", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u2", username: "org", role: "ORGANIZER" });

    render(await DashboardNav());

    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tournaments" })).toBeInTheDocument();
  });

  it("renders nothing when user is null", async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    const { container } = render(await DashboardNav());
    expect(container.firstChild).toBeNull();
  });

  it("links to the account page", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u2", username: "org", role: "ORGANIZER" });
    render(await DashboardNav());
    expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
  });

  it("prompts organizers without a verified email to enroll (#432)", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u2", username: "org", role: "ORGANIZER" });
    mockEmailStatus.mockResolvedValue({ email: null, emailVerifiedAt: null });
    render(await DashboardNav());
    expect(screen.getByTestId("email-prompt")).toBeInTheDocument();
  });

  it("does not prompt verified organizers or break when the lookup fails", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u2", username: "org", role: "ORGANIZER" });
    const { unmount } = render(await DashboardNav());
    expect(screen.queryByTestId("email-prompt")).not.toBeInTheDocument();
    unmount();
    mockEmailStatus.mockRejectedValue(new Error("db down"));
    render(await DashboardNav());
    expect(screen.getByRole("link", { name: "Tournaments" })).toBeInTheDocument();
    expect(screen.queryByTestId("email-prompt")).not.toBeInTheDocument();
  });
});
