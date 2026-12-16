import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

// Hoist mocks so they're available before module imports
const { mockRequireUser, mockListTournaments, mockListOrganizerGames } = vi.hoisted(() => ({
  mockRequireUser: vi.fn(),
  mockListTournaments: vi.fn(),
  mockListOrganizerGames: vi.fn(async () => ["SF6", "Tekken 8"]),
}));

vi.mock("@/lib/auth-guards", () => ({
  requireUser: mockRequireUser,
}));

vi.mock("@/server/services/tournaments", () => ({
  listTournaments: mockListTournaments,
  listOrganizerGames: mockListOrganizerGames,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/ui/LogoutButton", () => ({
  LogoutButton: () => <button data-testid="logout-button">Logout</button>,
}));

import TournamentsPage from "./page";

const FAKE_USER = { id: "user_1", username: "alice", role: "ORGANIZER" as const };

const SAMPLE_ITEMS = [
  {
    id: "t_1",
    name: "Summer Cup",
    gameTitle: "SF6",
    status: "ACTIVE" as const,
    displayStatus: "ACTIVE" as const,
    asset: "XLM" as const,
    entryFee: "10000000",
    pool: "30000000",
    totalCollected: "30000000",
    totalPaidOut: "0",
    totalRefunded: "0",
    participantCount: 3,
    refundClaimedCount: 0,
  },
  {
    id: "t_2",
    name: "Winter League",
    gameTitle: "Tekken 8",
    status: "DRAFT" as const,
    displayStatus: "DRAFT" as const,
    asset: "USDC" as const,
    entryFee: "5000000",
    pool: "0",
    totalCollected: "0",
    totalPaidOut: "0",
    totalRefunded: "0",
    participantCount: 0,
    refundClaimedCount: 0,
  },
];

describe("/tournaments page", () => {
  it("lists tournament names and renders a StatusChip per row", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Summer Cup")).toBeInTheDocument();
    expect(screen.getByText("Winter League")).toBeInTheDocument();

    // StatusChip renders the status text
    expect(screen.getByText("OPEN FOR JOINING")).toBeInTheDocument();
    expect(screen.getByText("PREPARING")).toBeInTheDocument();
    expect(screen.getAllByTestId("featured-card-visual")).toHaveLength(1);
  });

  it("shows pool amount and participant count for each row", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    // pool formatted from stroops
    expect(screen.getAllByText(/3 XLM/)).toHaveLength(2);
    // participant counts
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("renders a link to the detail page for each tournament", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    const links = screen.getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/tournaments/t_1");
    expect(hrefs).toContain("/tournaments/t_2");
  });

  it("renders the Create Tournament CTA linking to /tournaments/new", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    const cta = screen.getByRole("link", { name: /new tournament/i });
    expect(cta).toHaveAttribute("href", "/tournaments/new");
  });

  it("shows the empty state with Create CTA when items is empty", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: [], nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText(/no tournaments yet/i)).toBeInTheDocument();

    const createLinks = screen.getAllByRole("link", { name: /create your first tournament/i });
    expect(createLinks.length).toBeGreaterThan(0);
    expect(createLinks[0]).toHaveAttribute("href", "/tournaments/new");
  });

  it("shows a pagination link when nextCursor is present", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({
      items: SAMPLE_ITEMS,
      nextCursor: "cursor_abc",
    });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    const next = screen.getByRole("link", { name: /next page/i });
    expect(next).toHaveAttribute("href", expect.stringContaining("cursor=cursor_abc"));
    // On the first page there is no "First page" link.
    expect(screen.queryByRole("link", { name: /first page/i })).not.toBeInTheDocument();
  });

  it("does not show pagination when nextCursor is null", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("link", { name: /next page/i })).not.toBeInTheDocument();
  });

  it("has a single h1 heading", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Tournaments");
  });

  it("calls listTournaments with the session user id", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: [], nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    expect(mockListTournaments).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({ take: 20 }),
    );
  });
});

it("renders populated filters and preserves them in pagination", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: "next" });
  const filters = {
    search: "Summer & Cup",
    status: "ACTIVE",
    game: "SF6",
    asset: "XLM",
    deadlineFrom: "2026-12-07",
    deadlineTo: "2026-12-13",
    tz: "Asia/Manila",
    prizeMin: "5",
    prizeMax: "10.5",
    minPrice: "0",
    maxPrice: "2.5",
    sort: "deadline_asc",
    take: "10",
  };
  render(await TournamentsPage({ searchParams: Promise.resolve({ ...filters, cursor: "old" }) }));
  expect(screen.getByRole("searchbox")).toHaveValue(filters.search);
  expect(screen.getByLabelText("Status")).toHaveValue("ACTIVE");
  expect(screen.getByLabelText("Game")).toHaveValue("SF6");
  expect(screen.getByLabelText("Currency")).toHaveValue("XLM");
  expect(screen.getByLabelText("Settlement deadline from")).toHaveValue("2026-12-07");
  expect(screen.getByLabelText("Settlement deadline to")).toHaveValue("2026-12-13");
  expect(screen.getByLabelText("Minimum confirmed prize")).toHaveValue(5);
  expect(screen.getByLabelText("Maximum confirmed prize")).toHaveValue(10.5);
  expect(screen.getByLabelText("Minimum entry fee")).toHaveValue(0);
  const form = screen.getByRole("form", { name: "Tournament filters" });
  expect(form.querySelector('[name="tz"]')).toHaveValue("Asia/Manila");
  expect(screen.getByLabelText("Sort by")).toHaveValue("deadline_asc");
  expect(screen.getByLabelText("Per page")).toHaveValue("10");
  const href = screen.getByRole("link", { name: /next page/i }).getAttribute("href")!;
  const params = new URL(href, "http://localhost").searchParams;
  for (const [key, value] of Object.entries(filters)) expect(params.get(key)).toBe(value);
  expect(params.get("cursor")).toBe("next");
  expect(form.querySelector('[name="cursor"]')).toBeNull();
});

it("offers status values and only the organizer's own games", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: [], nextCursor: null });
  render(await TournamentsPage({ searchParams: Promise.resolve({}) }));
  expect(mockListOrganizerGames).toHaveBeenCalledWith("user_1");
  const game = screen.getByLabelText("Game") as HTMLSelectElement;
  expect([...game.options].map((o) => o.value)).toEqual(["", "SF6", "Tekken 8"]);
  const status = screen.getByLabelText("Status") as HTMLSelectElement;
  expect([...status.options].map((o) => o.value)).toEqual([
    "",
    "DRAFT",
    "ACTIVE",
    "FINISHED",
    "CANCELLED",
  ]);
  expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Name, game or ID");
});

it("rejects a confirmed-prize range without a currency and lists nothing", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockClear();
  render(await TournamentsPage({ searchParams: Promise.resolve({ prizeMin: "5" }) }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Choose a currency to filter by confirmed prize",
  );
  expect(mockListTournaments).not.toHaveBeenCalled();
});

it("shows a filtered empty state", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: [], nextCursor: null });
  render(await TournamentsPage({ searchParams: Promise.resolve({ search: "missing" }) }));
  expect(screen.getByText("No tournaments match your filters.")).toBeInTheDocument();
  expect(screen.queryByText(/create your first tournament/i)).not.toBeInTheDocument();
});

it("explains invalid ranges without silently returning unfiltered tournaments", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockClear();
  render(
    await TournamentsPage({
      searchParams: Promise.resolve({ minPrice: "5", maxPrice: "1", asset: "XLM" }),
    }),
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Maximum entry fee must be at least the minimum",
  );
  expect(mockListTournaments).not.toHaveBeenCalled();
});

it("keeps search and sort in view and folds the other filters under More filters", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });
  render(await TournamentsPage({ searchParams: Promise.resolve({}) }));
  const form = screen.getByRole("form", { name: "Tournament filters" });
  const details = form.querySelector("details")!;
  expect(details).not.toHaveAttribute("open");
  expect(details).not.toContainElement(within(form).getByLabelText("Search tournaments"));
  expect(details).not.toContainElement(within(form).getByLabelText("Sort by"));
  expect(details).not.toContainElement(within(form).getByLabelText("Per page"));
  expect(details).toContainElement(within(form).getByLabelText("Status"));
  expect(details).toContainElement(within(form).getByLabelText("Game"));
  expect(details).toContainElement(within(form).getByLabelText("Minimum confirmed prize"));
  expect(details).toContainElement(within(form).getByLabelText("Settlement deadline to"));
  expect(within(form).getByText("More filters")).toBeInTheDocument();
});

it("counts the filters applied inside More filters", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });
  render(
    await TournamentsPage({
      searchParams: Promise.resolve({
        search: "cup",
        status: "ACTIVE",
        asset: "XLM",
        prizeMin: "5",
        deadlineFrom: "2026-12-07",
      }),
    }),
  );
  const summary = screen
    .getByRole("form", { name: "Tournament filters" })
    .querySelector("summary")!;
  // Search is outside the panel, so it is not counted.
  expect(summary).toHaveTextContent("More filters4 active");
});

it("opens More filters when the filters can't be applied, so they can be fixed", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  render(await TournamentsPage({ searchParams: Promise.resolve({ prizeMin: "5" }) }));
  expect(
    screen.getByRole("form", { name: "Tournament filters" }).querySelector("details"),
  ).toHaveAttribute("open");
});

// --- #435: sorting, pagination, reset, empty and error states ---

const hrefOf = (name: RegExp) => {
  const href = screen.getByRole("link", { name }).getAttribute("href")!;
  return new URL(href, "http://localhost");
};

it("offers every sort order and page size, defaulting to newest first and 20", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });
  render(await TournamentsPage({ searchParams: Promise.resolve({}) }));
  const sort = screen.getByLabelText("Sort by") as HTMLSelectElement;
  expect(sort).toHaveValue("created_desc");
  expect([...sort.options].map((o) => o.value)).toEqual([
    "created_desc",
    "created_asc",
    "deadline_asc",
    "deadline_desc",
    "prize_desc",
    "prize_asc",
    "status_asc",
    "status_desc",
  ]);
  const size = screen.getByLabelText("Per page") as HTMLSelectElement;
  expect(size).toHaveValue("20");
  expect([...size.options].map((o) => o.value)).toEqual(["10", "20", "50"]);
  expect(mockListTournaments).toHaveBeenLastCalledWith(
    "user_1",
    expect.objectContaining({ sort: "created_desc", take: 20 }),
  );
});

it("passes the chosen sort and page size to the owner-scoped service", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });
  render(
    await TournamentsPage({ searchParams: Promise.resolve({ sort: "prize_desc", take: "50" }) }),
  );
  expect(mockListTournaments).toHaveBeenLastCalledWith(
    "user_1",
    expect.objectContaining({ sort: "prize_desc", take: 50 }),
  );
});

it("on a later page links back to the first page with the same filters, sort and size", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: "t_2" });
  const state = { status: "ACTIVE", sort: "status_desc", take: "10", tz: "Asia/Manila" };
  render(await TournamentsPage({ searchParams: Promise.resolve({ ...state, cursor: "t_0" }) }));

  const first = hrefOf(/first page/i);
  expect(Object.fromEntries(first.searchParams)).toEqual(state);
  const next = hrefOf(/next page/i);
  expect(Object.fromEntries(next.searchParams)).toEqual({ ...state, cursor: "t_2" });
  // The featured card belongs to the first page only.
  expect(screen.queryByTestId("featured-card-visual")).not.toBeInTheDocument();
});

it("Clear filters keeps sort, page size and timezone; Reset to defaults restores everything", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });
  render(
    await TournamentsPage({
      searchParams: Promise.resolve({
        search: "cup",
        asset: "XLM",
        sort: "deadline_desc",
        take: "50",
        tz: "Asia/Manila",
        cursor: "t_9",
      }),
    }),
  );
  const clear = hrefOf(/^clear filters$/i);
  expect(clear.pathname).toBe("/tournaments");
  expect(Object.fromEntries(clear.searchParams)).toEqual({
    sort: "deadline_desc",
    take: "50",
    tz: "Asia/Manila",
  });
  expect(screen.getByRole("link", { name: /reset to defaults/i })).toHaveAttribute(
    "href",
    "/tournaments",
  );
});

it("shows a filtered empty state whose recovery keeps the sort", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: [], nextCursor: null });
  render(
    await TournamentsPage({ searchParams: Promise.resolve({ game: "SF6", sort: "prize_asc" }) }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("No tournaments match your filters.");
  expect(Object.fromEntries(hrefOf(/clear filters to see all/i).searchParams)).toEqual({
    sort: "prize_asc",
  });
  expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
});

it("explains an invalid query and offers recovery links that drop the bad value", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockClear();
  render(
    await TournamentsPage({
      searchParams: Promise.resolve({ sort: "pool", take: "10", search: "cup" }),
    }),
  );
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("These filters can't be applied");
  expect(alert).toHaveTextContent("Unknown sort order");
  expect(mockListTournaments).not.toHaveBeenCalled();
  const recovery = screen.getAllByRole("link", { name: /^clear filters$/i });
  for (const link of recovery) {
    const url = new URL(link.getAttribute("href")!, "http://localhost");
    expect(Object.fromEntries(url.searchParams)).toEqual({ take: "10" });
  }
});

it("shows an out-of-date page with a way back to the first page", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockResolvedValue({ items: [], nextCursor: null, staleCursor: true });
  render(
    await TournamentsPage({
      searchParams: Promise.resolve({ sort: "deadline_asc", cursor: "someone_elses" }),
    }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("This page is out of date");
  expect(screen.queryByText(/no tournaments yet/i)).not.toBeInTheDocument();
  const back = hrefOf(/back to the first page/i);
  expect(Object.fromEntries(back.searchParams)).toEqual({ sort: "deadline_asc" });
  expect(screen.queryByRole("link", { name: /^first page$/i })).not.toBeInTheDocument();
});

it("shows a load error with Try again and Reset when the list cannot be loaded", async () => {
  mockRequireUser.mockResolvedValue(FAKE_USER);
  mockListTournaments.mockRejectedValue(new Error("db down"));
  mockListOrganizerGames.mockRejectedValueOnce(new Error("db down"));
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  render(
    await TournamentsPage({
      searchParams: Promise.resolve({ status: "ACTIVE", cursor: "t_4" }),
    }),
  );
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("We couldn't load your tournaments");
  expect(alert).toHaveTextContent("Your tournaments are unchanged");
  expect(Object.fromEntries(hrefOf(/try again/i).searchParams)).toEqual({
    status: "ACTIVE",
    cursor: "t_4",
  });
  expect(screen.getAllByRole("link", { name: /reset to defaults/i })[0]).toHaveAttribute(
    "href",
    "/tournaments",
  );
  // The form still renders, so the organizer can change filters.
  expect(screen.getByRole("form", { name: "Tournament filters" })).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Tournament list" })).not.toBeInTheDocument();
  spy.mockRestore();
});
