import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { getTournamentLifecyclePresentation } from "./TournamentLifecycle";
import { StatusChip } from "./StatusChip";

it("shows full registration without preventing settlement or refunds", () => {
  const presentation = getTournamentLifecyclePresentation({
    status: "ACTIVE",
    displayStatus: "FULL",
    contractVersion: "CURRENT",
    hasConfirmedPayouts: false,
  });
  expect(presentation.title).toMatch(/FULL/);
  expect(presentation.detail).toMatch(/referee can still settle/);
  expect(presentation.detail).toMatch(/refund rules still apply/);
  render(<StatusChip status="FULL" />);
  expect(screen.getByTestId("status-chip")).toHaveTextContent("REGISTRATION CLOSED");
});
