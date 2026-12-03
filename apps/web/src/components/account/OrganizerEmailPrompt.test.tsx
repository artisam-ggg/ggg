import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { OrganizerEmailPrompt } from "./OrganizerEmailPrompt";

beforeEach(() => window.sessionStorage.clear());

describe("OrganizerEmailPrompt (#432)", () => {
  it("links to account enrollment and can be dismissed for the session", async () => {
    const { unmount } = render(<OrganizerEmailPrompt />);
    expect(await screen.findByRole("link", { name: "Add email" })).toHaveAttribute(
      "href",
      "/account",
    );
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("link", { name: "Add email" })).not.toBeInTheDocument();
    unmount();
    render(<OrganizerEmailPrompt />);
    expect(screen.queryByRole("link", { name: "Add email" })).not.toBeInTheDocument();
  });
});
