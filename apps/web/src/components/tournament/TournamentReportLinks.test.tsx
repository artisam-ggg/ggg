import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TournamentReportLinks } from "./TournamentReportLinks";

describe("TournamentReportLinks (#443)", () => {
  it("links to the owner-only PDF and Excel downloads", () => {
    render(<TournamentReportLinks tournamentId="t_1" />);
    expect(screen.getByRole("heading", { name: "Tournament report" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
      "href",
      "/api/tournaments/t_1/report?format=pdf",
    );
    expect(screen.getByRole("link", { name: "Download Excel (.xlsx)" })).toHaveAttribute(
      "href",
      "/api/tournaments/t_1/report?format=xlsx",
    );
  });
});
