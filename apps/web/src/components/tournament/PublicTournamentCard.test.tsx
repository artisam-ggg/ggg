import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PublicDirectoryItem } from "@/server/services/public-directory";
import { PublicTournamentCard, formatDeadline } from "./PublicTournamentCard";

const ITEM: PublicDirectoryItem = {
  id: "t_1",
  name: "Manila Weekly",
  gameTitle: "Street Fighter 6",
  organizerPublicName: "Manila Esports",
  asset: "XLM",
  entryFee: "10000000",
  prizePool: "125000000",
  settlementDeadline: "2026-12-20T00:00:00.000Z",
  participantCount: 3,
  maxParticipants: 16,
};

const detail = (label: string) => screen.getByText(label).nextElementSibling as HTMLElement;

describe("formatDeadline", () => {
  it("shows the instant in the chosen timezone and names the zone", () => {
    expect(formatDeadline(ITEM.settlementDeadline, "Asia/Manila")).toMatch(
      /^Dec 20, 2026, 8:00\sAM \(Asia\/Manila\)$/,
    );
    expect(formatDeadline(ITEM.settlementDeadline, "UTC")).toMatch(
      /^Dec 20, 2026, 12:00\sAM \(UTC\)$/,
    );
  });
});

describe("PublicTournamentCard", () => {
  it("links the tournament name to its public page", () => {
    render(<PublicTournamentCard t={ITEM} timeZone="UTC" />);
    const heading = screen.getByRole("heading", { name: "Manila Weekly" });
    expect(within(heading).getByRole("link")).toHaveAttribute("href", "/tournaments/t_1");
  });

  it("shows the game and the organizer's public name", () => {
    render(<PublicTournamentCard t={ITEM} timeZone="UTC" />);
    expect(screen.getByText("Street Fighter 6")).toBeInTheDocument();
    expect(screen.getByText(/Hosted by/)).toHaveTextContent("Hosted by Manila Esports");
  });

  it("shows the entry fee, confirmed prize pool, players and deadline", () => {
    render(<PublicTournamentCard t={ITEM} timeZone="Asia/Manila" />);
    expect(detail("Entry fee")).toHaveTextContent("1 XLM");
    expect(detail("Confirmed prize pool")).toHaveTextContent("12.5 XLM");
    expect(detail("Players")).toHaveTextContent("3 / 16 players");
    const deadline = within(detail("Settlement deadline")).getByText(/Asia\/Manila/);
    expect(deadline.tagName).toBe("TIME");
    expect(deadline).toHaveAttribute("datetime", "2026-12-20T00:00:00.000Z");
  });

  it("says free entry and no cap where they apply", () => {
    render(
      <PublicTournamentCard
        t={{ ...ITEM, entryFee: "0", prizePool: "0", maxParticipants: null }}
        timeZone="UTC"
      />,
    );
    expect(detail("Entry fee")).toHaveTextContent("Free entry");
    expect(detail("Confirmed prize pool")).toHaveTextContent("0 XLM");
    expect(detail("Players")).toHaveTextContent("3 players · no cap");
  });
});
