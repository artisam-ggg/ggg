import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockListPublicTournaments } = vi.hoisted(() => ({
  mockListPublicTournaments: vi.fn(),
}));

vi.mock("@/server/services/public-directory", () => ({
  listPublicTournaments: mockListPublicTournaments,
}));
// Discovery is anonymous: the page must never consult the session.
vi.mock("@/lib/auth-guards", () => {
  throw new Error("the discovery page must not import auth guards");
});
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    prefetch,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    prefetch?: boolean;
    [key: string]: unknown;
  }) => {
    void prefetch; // a Next.js prop, not an <a> attribute
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

import DiscoverPage from "./page";

const ITEM = {
  id: "t_1",
  name: "Manila Weekly",
  gameTitle: "SF6",
  organizerPublicName: "Manila Esports",
  asset: "XLM" as const,
  entryFee: "0",
  prizePool: "50000000",
  settlementDeadline: "2026-12-20T00:00:00.000Z",
  participantCount: 3,
  maxParticipants: 16,
};

function pageOf(overrides: Record<string, unknown> = {}) {
  return {
    items: [ITEM, { ...ITEM, id: "t_2", name: "Cebu Clash", organizerPublicName: "Cebu Arena" }],
    page: 1,
    pageSize: 20,
    total: 2,
    totalPages: 1,
    facets: { games: ["SF6", "Tekken 8"], organizers: ["Cebu Arena", "Manila Esports"] },
    ...overrides,
  };
}

async function renderWith(params: Record<string, string> = {}) {
  render(await DiscoverPage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockListPublicTournaments.mockResolvedValue(pageOf());
});

describe("/discover", () => {
  it("renders for anonymous visitors with a Testnet note", async () => {
    await renderWith();
    expect(screen.getByRole("heading", { level: 1, name: "Discover tournaments" })).toBeVisible();
    expect(screen.getByText(/Testnet only/)).toBeInTheDocument();
  });

  it("lists open tournaments with their organizer names", async () => {
    await renderWith();
    expect(screen.getByRole("status")).toHaveTextContent("2 open tournaments");
    const list = screen.getByRole("list", { name: "Open tournaments" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Manila Weekly" })).toHaveAttribute(
      "href",
      "/tournaments/t_1",
    );
    expect(screen.getByText("Cebu Arena", { selector: "span" })).toBeInTheDocument();
  });

  it("passes the parsed query to the directory", async () => {
    await renderWith({ search: "cup", asset: "XLM", feeMin: "1", sort: "fee_asc", page: "1" });
    expect(mockListPublicTournaments).toHaveBeenCalledWith(
      expect.objectContaining({ search: "cup", asset: "XLM", feeMin: "1", sort: "fee_asc" }),
    );
  });

  it("labels every search, filter and sort control", async () => {
    await renderWith();
    const form = screen.getByRole("search", { name: "Tournament filters" });
    expect(form).toHaveAttribute("action", "/discover");
    expect(form).toHaveAttribute("method", "get");
    for (const label of [
      "Search tournaments",
      "Game",
      "Organizer",
      "Currency",
      "Free entry only",
      "Minimum entry fee",
      "Maximum entry fee",
      "Minimum prize pool",
      "Maximum prize pool",
      "Settlement deadline from",
      "Settlement deadline to",
      "Sort by",
      "Per page",
    ]) {
      expect(within(form).getByLabelText(label)).toBeInTheDocument();
    }
    const game = within(form).getByLabelText("Game");
    expect(
      within(game)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["All games", "SF6", "Tekken 8"]);
    const organizer = within(form).getByLabelText("Organizer");
    expect(within(organizer).getByRole("option", { name: "Manila Esports" })).toBeInTheDocument();
  });

  it("keeps the submitted values in the form", async () => {
    await renderWith({ game: "Chess", free: "1", sort: "prize_desc", pageSize: "50" });
    expect(screen.getByLabelText("Game")).toHaveValue("Chess");
    expect(screen.getByLabelText("Free entry only")).toBeChecked();
    expect(screen.getByLabelText("Sort by")).toHaveValue("prize_desc");
    expect(screen.getByLabelText("Per page")).toHaveValue("50");
  });

  it("clears filters but keeps sort, page size and timezone; reset clears everything", async () => {
    await renderWith({
      search: "cup",
      sort: "fee_asc",
      pageSize: "10",
      tz: "Asia/Manila",
      page: "2",
    });
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/discover?sort=fee_asc&pageSize=10&tz=Asia%2FManila",
    );
    expect(screen.getByRole("link", { name: "Reset to defaults" })).toHaveAttribute(
      "href",
      "/discover",
    );
  });

  it("keeps search and sort in view and folds the other filters under More filters", async () => {
    await renderWith({});
    const form = screen.getByRole("search", { name: "Tournament filters" });
    const details = form.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(details).not.toContainElement(within(form).getByLabelText("Search tournaments"));
    expect(details).not.toContainElement(within(form).getByLabelText("Sort by"));
    expect(details).toContainElement(within(form).getByLabelText("Game"));
    expect(details).toContainElement(within(form).getByLabelText("Minimum entry fee"));
    expect(within(form).getByText("More filters")).toBeInTheDocument();
    expect(within(form).queryByText(/active/)).not.toBeInTheDocument();
  });

  it("counts the filters applied inside More filters", async () => {
    await renderWith({ search: "cup", game: "Chess", free: "1", asset: "XLM", feeMin: "1" });
    const summary = screen
      .getByRole("search", { name: "Tournament filters" })
      .querySelector("summary")!;
    expect(summary).toHaveTextContent("More filters4 active");
  });

  it("opens More filters when the filters can't be applied, so they can be fixed", async () => {
    await renderWith({ feeMin: "5" });
    expect(screen.getByRole("alert")).toHaveTextContent("These filters can't be applied");
    expect(
      screen.getByRole("search", { name: "Tournament filters" }).querySelector("details"),
    ).toHaveAttribute("open");
  });

  it("shows deadlines in the timezone from the URL", async () => {
    await renderWith({ tz: "Asia/Manila" });
    expect(screen.getAllByText(/Dec 20, 2026, 8:00\sAM \(Asia\/Manila\)/)).toHaveLength(2);
  });

  it("explains filters that can't be applied, without querying", async () => {
    await renderWith({ prizeMin: "5" });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("These filters can't be applied");
    expect(alert).toHaveTextContent("Choose a currency to filter by prize pool");
    expect(mockListPublicTournaments).not.toHaveBeenCalled();
  });

  it("shows an error state with a retry when the directory fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockListPublicTournaments.mockRejectedValue(new Error("db down"));
    await renderWith({ search: "cup" });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load tournaments");
    expect(within(alert).getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      "/discover?search=cup",
    );
  });

  it("tells filtered and unfiltered empty results apart", async () => {
    mockListPublicTournaments.mockResolvedValue(pageOf({ items: [], total: 0, totalPages: 0 }));
    await renderWith({ search: "zzz" });
    expect(screen.getByRole("status")).toHaveTextContent("No open tournaments match your filters.");
    expect(
      within(screen.getByRole("status")).getByRole("link", { name: "Clear filters" }),
    ).toHaveAttribute("href", "/discover");
  });

  it("explains an empty directory", async () => {
    mockListPublicTournaments.mockResolvedValue(pageOf({ items: [], total: 0, totalPages: 0 }));
    await renderWith();
    expect(screen.getByRole("status")).toHaveTextContent("No open tournaments right now.");
  });

  it("offers the first page when a page is past the end", async () => {
    mockListPublicTournaments.mockResolvedValue(
      pageOf({ items: [], page: 4, total: 5, totalPages: 1 }),
    );
    await renderWith({ search: "cup", page: "4" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "This page is past the end of the results",
    );
    expect(screen.getByRole("link", { name: "Back to the first page" })).toHaveAttribute(
      "href",
      "/discover?search=cup",
    );
  });

  it("pages with Previous and Next links that keep the filters", async () => {
    mockListPublicTournaments.mockResolvedValue(pageOf({ page: 2, total: 45, totalPages: 3 }));
    await renderWith({ search: "cup", page: "2" });
    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(nav).toHaveTextContent("Page 2 of 3");
    expect(within(nav).getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/discover?search=cup",
    );
    expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/discover?search=cup&page=3",
    );
  });

  it("hides Previous on the first page and Next on the last", async () => {
    await renderWith();
    expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
    mockListPublicTournaments.mockResolvedValue(pageOf({ page: 3, total: 45, totalPages: 3 }));
    await renderWith({ page: "3" });
    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(within(nav).queryByRole("link", { name: "Next page" })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/discover?page=2",
    );
  });
});
