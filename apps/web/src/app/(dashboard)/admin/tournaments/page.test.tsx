import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("@/server/services/admin", () => ({ listAllTournaments: vi.fn() }));
import { requireUser } from "@/lib/auth-guards";
import { listAllTournaments } from "@/server/services/admin";
import AdminTournamentsPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
  vi.mocked(listAllTournaments).mockResolvedValue({
    items: [
      {
        id: "t1",
        name: "Summer Cup",
        gameTitle: "SF6",
        status: "ACTIVE",
        asset: "USDC",
        entryFee: "100",
        pool: "500",
        participantCount: 5,
        organizerId: "u1",
        organizerUsername: "Alex",
        createdAt: "2026-10-24T00:00:00Z",
      },
    ],
    nextCursor: "t1",
    total: 61,
  });
});

describe("admin tournament search and filters", () => {
  it("retains creation dates when jumping to a numbered page and resets paging on filter submission", async () => {
    render(
      await AdminTournamentsPage({
        searchParams: Promise.resolve({
          page: "3",
          take: "10",
          status: "ACTIVE",
          startDate: "2026-10-01",
          endDate: "2026-10-26",
        }),
      }),
    );
    expect(screen.getByLabelText("Created from (UTC)")).toHaveValue("2026-10-01");
    expect(screen.getByLabelText("Created through (UTC)")).toHaveValue("2026-10-26");
    const params = new URL(
      screen.getByRole("link", { name: "Go to page 6" }).getAttribute("href")!,
      "http://localhost",
    ).searchParams;
    expect(Object.fromEntries(params)).toEqual({
      status: "ACTIVE",
      take: "10",
      page: "6",
      startDate: "2026-10-01",
      endDate: "2026-10-26",
    });
    const form = screen.getByRole("form", {
      name: "Search and filter tournaments",
    }) as HTMLFormElement;
    expect(new FormData(form).has("page")).toBe(false);
    expect(screen.getByText(/Page 3 of 7/)).toBeInTheDocument();
  });
  it("can return to the previous page without losing filters", async () => {
    render(
      await AdminTournamentsPage({
        searchParams: Promise.resolve({
          page: "3",
          take: "10",
          search: "Cup",
          status: "ACTIVE",
          asset: "USDC",
        }),
      }),
    );
    expect(listAllTournaments).toHaveBeenCalledWith({
      page: 3,
      take: 10,
      search: "Cup",
      status: "ACTIVE",
      asset: "USDC",
    });
    const previous = new URL(
      screen.getByRole("link", { name: "Previous" }).getAttribute("href")!,
      "http://localhost",
    );
    expect(Object.fromEntries(previous.searchParams)).toEqual({
      page: "2",
      take: "10",
      search: "Cup",
      status: "ACTIVE",
      asset: "USDC",
    });
  });
  it("shows current filters and retains them on the next page", async () => {
    render(
      await AdminTournamentsPage({
        searchParams: Promise.resolve({
          search: " Summer & Cup ",
          status: "ACTIVE",
          asset: "USDC",
          take: "10",
        }),
      }),
    );
    expect(requireUser).toHaveBeenCalledWith("ADMIN");
    expect(listAllTournaments).toHaveBeenCalledWith({
      search: "Summer & Cup",
      status: "ACTIVE",
      asset: "USDC",
      take: 10,
    });
    expect(screen.getByRole("searchbox", { name: "Search tournaments" })).toHaveValue(
      "Summer & Cup",
    );
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("ACTIVE");
    expect(screen.getByRole("combobox", { name: "Asset" })).toHaveValue("USDC");
    const next = new URL(
      screen.getByRole("link", { name: "Next" }).getAttribute("href")!,
      "http://localhost",
    );
    expect(Object.fromEntries(next.searchParams)).toEqual({
      search: "Summer & Cup",
      status: "ACTIVE",
      asset: "USDC",
      take: "10",
      page: "2",
    });
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/admin/tournaments",
    );
    expect(screen.getByRole("link", { name: "Manage" })).toHaveAttribute(
      "href",
      "/admin/tournaments/t1",
    );
  });

  it("submits new filters together and resets pagination", async () => {
    render(
      await AdminTournamentsPage({
        searchParams: Promise.resolve({ cursor: "old-page", take: "10" }),
      }),
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Alex" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
      target: { value: "FINISHED" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Asset" }), { target: { value: "XLM" } });
    const form = screen.getByRole("form", {
      name: "Search and filter tournaments",
    }) as HTMLFormElement;
    expect(form).toHaveAttribute("action", "/admin/tournaments");
    expect(form).toHaveAttribute("method", "get");
    expect(Object.fromEntries(new FormData(form))).toEqual({
      startDate: "",
      endDate: "",
      search: "Alex",
      status: "FINISHED",
      asset: "XLM",
      take: "10",
    });
  });

  it("offers all statuses and assets by default", async () => {
    render(await AdminTournamentsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Asset" })).toHaveValue("");
    for (const name of ["Draft", "Active", "Finished", "Cancelled", "XLM", "USDC"])
      expect(screen.getByRole("option", { name })).toBeInTheDocument();
  });

  it("shows a helpful no-results message", async () => {
    vi.mocked(listAllTournaments).mockResolvedValue({ items: [], nextCursor: null, total: 0 });
    render(await AdminTournamentsPage({ searchParams: Promise.resolve({ status: "CANCELLED" }) }));
    expect(screen.getByText(/No tournaments match your search and filters/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
  });

  it.each([
    { status: "PENDING" },
    { asset: "BTC" },
    { search: ["one", "two"] },
    { search: "a".repeat(121) },
  ])("offers a reset for invalid filters without querying tournaments: %j", async (params) => {
    render(await AdminTournamentsPage({ searchParams: Promise.resolve(params) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid tournament filters");
    expect(screen.getByRole("link", { name: "Reset filters" })).toHaveAttribute(
      "href",
      "/admin/tournaments",
    );
    expect(listAllTournaments).not.toHaveBeenCalled();
  });

  it("requires admin access before querying tournaments", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("Forbidden"));
    await expect(AdminTournamentsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "Forbidden",
    );
    expect(listAllTournaments).not.toHaveBeenCalled();
  });
});
