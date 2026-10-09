import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OrganizerParticipantRoster } from "./OrganizerParticipantRoster";

const mockParticipants = [
  {
    playerAddr: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI",
    name: "ShadowStriker",
    contactNumber: "+1-555-0199",
    joinedAt: "2026-10-09T10:00:00.000Z",
    joinTxHash: "TX_123",
  },
  {
    playerAddr: "GCFXHS4GXL6BVUCXBWXGTITROWLVYXQKQLF4YH5O5JT3YZXCYPAFBJZB",
    name: "PixelQueen",
    contactNumber: "@pixel_tg",
    joinedAt: "2026-10-09T11:30:00.000Z",
    joinTxHash: "TX_456",
  },
];

describe("OrganizerParticipantRoster", () => {
  it("renders participant names, wallet addresses, and confidential contact numbers", () => {
    render(<OrganizerParticipantRoster participants={mockParticipants} />);

    expect(screen.getByText("ShadowStriker")).toBeInTheDocument();
    expect(screen.getByText("+1-555-0199")).toBeInTheDocument();
    expect(screen.getByText("PixelQueen")).toBeInTheDocument();
    expect(screen.getByText("@pixel_tg")).toBeInTheDocument();
    expect(screen.getByText(/confidential · organizer only/i)).toBeInTheDocument();
  });

  it("filters participants by search query", () => {
    render(<OrganizerParticipantRoster participants={mockParticipants} />);

    const searchInput = screen.getByPlaceholderText(/search participants/i);
    fireEvent.change(searchInput, { target: { value: "Pixel" } });

    expect(screen.getByText("PixelQueen")).toBeInTheDocument();
    expect(screen.queryByText("ShadowStriker")).not.toBeInTheDocument();
  });

  it("shows empty state when no participants are present", () => {
    render(<OrganizerParticipantRoster participants={[]} />);

    expect(screen.getByText(/no registered participants yet/i)).toBeInTheDocument();
  });
});
