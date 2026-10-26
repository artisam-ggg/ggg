import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-guards", () => ({ requireUser: vi.fn() }));
vi.mock("@/server/services/admin", () => ({ listUsers: vi.fn() }));
import { requireUser } from "@/lib/auth-guards";
import { listUsers } from "@/server/services/admin";
import AdminUsersPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "admin", username: "admin", role: "ADMIN" });
  vi.mocked(listUsers).mockResolvedValue({
    items: [{ id: "u1", username: "Alex", role: "ORGANIZER", createdAt: "2026-10-24T00:00:00Z" }],
    nextCursor: "u1",
    total: 61,
  });
});

describe("admin user search and filters", () => {
  it("retains creation dates when jumping to a numbered page and resets paging on filter submission", async () => {
    render(
      await AdminUsersPage({
        searchParams: Promise.resolve({
          page: "3",
          take: "10",
          role: "ADMIN",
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
      role: "ADMIN",
      take: "10",
      page: "6",
      startDate: "2026-10-01",
      endDate: "2026-10-26",
    });
    const form = screen.getByRole("form", { name: "Search and filter users" }) as HTMLFormElement;
    expect(new FormData(form).has("page")).toBe(false);
    expect(screen.getByText(/Page 3 of 7/)).toBeInTheDocument();
  });
  it("can return to the previous page without losing filters", async () => {
    render(
      await AdminUsersPage({
        searchParams: Promise.resolve({ page: "3", take: "10", search: "Alex", role: "ORGANIZER" }),
      }),
    );
    expect(listUsers).toHaveBeenCalledWith({
      page: 3,
      take: 10,
      search: "Alex",
      role: "ORGANIZER",
    });
    const previous = new URL(
      screen.getByRole("link", { name: "Previous" }).getAttribute("href")!,
      "http://localhost",
    );
    expect(Object.fromEntries(previous.searchParams)).toEqual({
      page: "2",
      take: "10",
      search: "Alex",
      role: "ORGANIZER",
    });
  });
  it("shows the current filters and preserves them on the next page", async () => {
    render(
      await AdminUsersPage({
        searchParams: Promise.resolve({ search: " Alex ", role: "ORGANIZER", take: "10" }),
      }),
    );
    expect(requireUser).toHaveBeenCalledWith("ADMIN");
    expect(listUsers).toHaveBeenCalledWith({ search: "Alex", role: "ORGANIZER", take: 10 });
    expect(screen.getByRole("searchbox", { name: "Search username" })).toHaveValue("Alex");
    expect(screen.getByRole("combobox", { name: "Role" })).toHaveValue("ORGANIZER");
    const next = new URL(
      screen.getByRole("link", { name: "Next" }).getAttribute("href")!,
      "http://localhost",
    );
    expect(Object.fromEntries(next.searchParams)).toEqual({
      search: "Alex",
      role: "ORGANIZER",
      take: "10",
      page: "2",
    });
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/admin/users",
    );
    expect(screen.getByRole("link", { name: "Manage" })).toHaveAttribute("href", "/admin/users/u1");
  });

  it("submits changed filters together and resets pagination", async () => {
    render(
      await AdminUsersPage({ searchParams: Promise.resolve({ cursor: "old-page", take: "10" }) }),
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "new user" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Role" }), {
      target: { value: "ADMIN" },
    });
    const form = screen.getByRole("form", { name: "Search and filter users" }) as HTMLFormElement;
    expect(form).toHaveAttribute("action", "/admin/users");
    expect(form).toHaveAttribute("method", "get");
    expect(Object.fromEntries(new FormData(form))).toEqual({
      startDate: "",
      endDate: "",
      search: "new user",
      role: "ADMIN",
      take: "10",
    });
  });

  it("shows a helpful empty state when no users match", async () => {
    vi.mocked(listUsers).mockResolvedValue({ items: [], nextCursor: null, total: 0 });
    render(await AdminUsersPage({ searchParams: Promise.resolve({ search: "missing" }) }));
    expect(screen.getByText(/No users match your search and filters/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
  });

  it.each([{ role: "PLAYER" }, { search: ["one", "two"] }, { search: "a".repeat(101) }])(
    "offers a reset for invalid filters without querying users: %j",
    async (params) => {
      render(await AdminUsersPage({ searchParams: Promise.resolve(params) }));
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid user filters");
      expect(screen.getByRole("link", { name: "Reset filters" })).toHaveAttribute(
        "href",
        "/admin/users",
      );
      expect(listUsers).not.toHaveBeenCalled();
    },
  );

  it("requires admin access before querying users", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("Forbidden"));
    await expect(AdminUsersPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "Forbidden",
    );
    expect(listUsers).not.toHaveBeenCalled();
  });
});
