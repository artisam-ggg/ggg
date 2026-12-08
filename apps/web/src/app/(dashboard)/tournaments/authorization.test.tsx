// Month 2 #435: anonymous access to the organizer dashboard pages. The real
// auth guard runs; only the session lookup is stubbed. (The middleware also
// redirects these paths; see src/middleware.test.ts. This proves the page
// itself refuses even if the middleware is bypassed.)
import { beforeEach, describe, expect, it, vi } from "vitest";

const { session, sessionValid, mockListTournaments } = vi.hoisted(() => ({
  session: {
    current: null as null | { user: { id: string; username: string; role: string }; sid: string },
  },
  sessionValid: { current: true },
  mockListTournaments: vi.fn(async () => ({ items: [], nextCursor: null })),
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => session.current) }));
vi.mock("@/lib/session-store", () => ({
  isSessionValid: vi.fn(async () => sessionValid.current),
}));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));
vi.mock("@/lib/env", () => ({ env: { NETWORK_PASSPHRASE: "Test SDF Network ; September 2015" } }));
vi.mock("@/server/services/tournaments", () => ({
  listTournaments: mockListTournaments,
  listOrganizerGames: vi.fn(async () => []),
}));
vi.mock("@/components/tournament/CreateTournamentForm", () => ({
  CreateTournamentForm: () => null,
}));

import { render } from "@testing-library/react";
import TournamentsPage from "./page";
import NewTournamentPage from "./new/page";

const ORGANIZER = { id: "owner_1", username: "owner", role: "ORGANIZER" };

beforeEach(() => {
  vi.clearAllMocks();
  sessionValid.current = true;
  session.current = null;
});

describe("organizer dashboard pages", () => {
  it.each([
    ["/tournaments", () => TournamentsPage({ searchParams: Promise.resolve({}) })],
    ["/tournaments/new", () => NewTournamentPage()],
  ])("%s redirects an anonymous visitor to /login before loading data", async (_path, load) => {
    await expect(load()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockListTournaments).not.toHaveBeenCalled();
  });

  it("redirects a revoked session to /login", async () => {
    session.current = { user: ORGANIZER, sid: "revoked" };
    sessionValid.current = false;
    await expect(TournamentsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mockListTournaments).not.toHaveBeenCalled();
  });

  it("scopes the list to the session user, whatever the query string says", async () => {
    session.current = { user: ORGANIZER, sid: "valid" };
    render(
      await TournamentsPage({
        searchParams: Promise.resolve({ organizerId: "someone_else", sort: "prize_desc" }),
      }),
    );
    expect(mockListTournaments).toHaveBeenCalledWith(
      "owner_1",
      expect.not.objectContaining({ organizerId: expect.anything() }),
    );
  });
});
