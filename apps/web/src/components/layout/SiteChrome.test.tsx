import { render, screen, within } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

describe("SiteHeader", () => {
  it("links the GGG logo home with an accessible name", () => {
    render(<SiteHeader />);
    const home = within(screen.getByRole("banner")).getByRole("link", { name: "GGG home" });
    expect(home).toHaveAttribute("href", "/");
    // The mark is decorative; the link label names it.
    expect(home.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("offers discovery, the player's tournaments and the organizer dashboard", () => {
    render(<SiteHeader />);
    const nav = within(screen.getByRole("navigation", { name: "Main" }));
    expect(
      nav.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Discover", "/discover"],
      ["My tournaments", "/participations"],
      ["Organize", "/tournaments"],
    ]);
  });
});

describe("SiteFooter", () => {
  it("names Good Game Guild and links to Discover and the privacy policy", () => {
    render(<SiteFooter />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Good Game Guild");
    expect(footer).not.toHaveTextContent("Testnet");
    const nav = within(screen.getByRole("navigation", { name: "Footer" }));
    expect(nav.getByRole("link", { name: "Discover" })).toHaveAttribute("href", "/discover");
    expect(nav.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(footer).toHaveTextContent(`© ${new Date().getFullYear()} GGG`);
  });
});
