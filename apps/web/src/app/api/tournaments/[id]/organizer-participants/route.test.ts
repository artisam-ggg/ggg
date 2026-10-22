import { describe, it, expect, vi, beforeEach } from "vitest";

const mockRequireUser = vi.fn();
vi.mock("@/lib/auth-guards", () => ({
  requireUser: (...args: unknown[]) => mockRequireUser(...args),
  AuthError: class AuthError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

const mockGetOrganizerParticipants = vi.fn();
vi.mock("@/server/services/tournaments", () => ({
  getOrganizerParticipants: (...args: unknown[]) => mockGetOrganizerParticipants(...args),
}));

import { GET } from "./route";
import { AuthError } from "@/lib/auth-guards";

describe("GET /api/tournaments/[id]/organizer-participants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 with participant details including contact numbers for tournament organizer", async () => {
    mockRequireUser.mockResolvedValue({ id: "org_1", role: "ORGANIZER" });
    mockGetOrganizerParticipants.mockResolvedValue([
      {
        playerAddr: "GPLAYER1",
        name: "ProPlayer",
        contactNumber: "+1-555-0199",
        email: "player@example.com",
        joinedAt: "2026-10-09T00:00:00.000Z",
        joinTxHash: "TX_1",
      },
    ]);

    const req = new Request("http://localhost/api/tournaments/t_1/organizer-participants");
    const res = await GET(req, { params: Promise.resolve({ id: "t_1" }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data).toEqual([
      {
        playerAddr: "GPLAYER1",
        name: "ProPlayer",
        contactNumber: "+1-555-0199",
        email: "player@example.com",
        joinedAt: "2026-10-09T00:00:00.000Z",
        joinTxHash: "TX_1",
      },
    ]);
    expect(mockGetOrganizerParticipants).toHaveBeenCalledWith("t_1", "org_1");
  });

  it("returns 401/403 if user is not authenticated", async () => {
    mockRequireUser.mockRejectedValue(new AuthError("Authentication required", 401));

    const req = new Request("http://localhost/api/tournaments/t_1/organizer-participants");
    const res = await GET(req, { params: Promise.resolve({ id: "t_1" }) });
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.ok).toBe(false);
  });

  it("returns 403 if authenticated user is not the organizer of the tournament", async () => {
    mockRequireUser.mockResolvedValue({ id: "intruder_user", role: "PLAYER" });
    const forbiddenError = Object.assign(
      new Error("Only the tournament organizer can view participant contact numbers"),
      { status: 403 },
    );
    mockGetOrganizerParticipants.mockRejectedValue(forbiddenError);

    const req = new Request("http://localhost/api/tournaments/t_1/organizer-participants");
    const res = await GET(req, { params: Promise.resolve({ id: "t_1" }) });
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.ok).toBe(false);
  });

  it("returns 404 if tournament is not found", async () => {
    mockRequireUser.mockResolvedValue({ id: "org_1", role: "ORGANIZER" });
    mockGetOrganizerParticipants.mockResolvedValue(null);

    const req = new Request("http://localhost/api/tournaments/t_404/organizer-participants");
    const res = await GET(req, { params: Promise.resolve({ id: "t_404" }) });
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.ok).toBe(false);
  });
});
