import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Pagination } from "./Pagination";

describe("numbered admin pagination", () => {
  it("shows all pages in a small report and links directly to the chosen page", () => {
    render(
      <Pagination
        pathname="/admin/users"
        params={new URLSearchParams("role=ADMIN&startDate=2026-10-01&endDate=2026-10-26&take=10")}
        page={2}
        count={10}
        total={42}
        pageSize={10}
        hasNext
        label="Users"
      />,
    );
    expect(screen.getByText(/Page 2 of 5/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to page 2" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const params = new URL(
      screen.getByRole("link", { name: "Go to page 5" }).getAttribute("href")!,
      "http://localhost",
    ).searchParams;
    expect(Object.fromEntries(params)).toEqual({
      role: "ADMIN",
      startDate: "2026-10-01",
      endDate: "2026-10-26",
      take: "10",
      page: "5",
    });
    expect(screen.getAllByRole("link", { name: /Go to page/ })).toHaveLength(5);
  });

  it("provides a jump field for long reports while retaining multi-select filters and another table's page", () => {
    render(
      <Pagination
        pathname="/admin/activity"
        params={
          new URLSearchParams("source=events&role=PLAYER&role=REFEREE&usersPage=2&cursor=old")
        }
        page={50}
        count={25}
        total={2500}
        pageSize={25}
        hasNext
        label="Activity"
      />,
    );
    expect(screen.getByText(/Page 50 of 100/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Go to page/ }).length).toBeLessThan(10);
    expect(screen.getByRole("link", { name: "Go to page 100" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Go to page" }), {
      target: { value: "80" },
    });
    const form = screen.getByRole("form", { name: "Choose activity page" }) as HTMLFormElement;
    const data = new FormData(form);
    expect(data.getAll("role")).toEqual(["PLAYER", "REFEREE"]);
    expect(data.get("usersPage")).toBe("2");
    expect(data.get("page")).toBe("80");
    expect(data.has("cursor")).toBe(false);
  });

  it("shows one page for empty reports and disables unavailable directions", () => {
    render(
      <Pagination
        pathname="/admin/users"
        params={new URLSearchParams()}
        page={1}
        count={0}
        total={0}
        pageSize={20}
        hasNext={false}
        label="Users"
      />,
    );
    expect(screen.getByText(/Page 1 of 1/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Previous" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
  });
});
