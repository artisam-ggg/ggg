import { render, screen } from "@testing-library/react";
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

    const loadMore = screen.getByRole("link", { name: /load more/i });
    expect(loadMore).toHaveAttribute("href", expect.stringContaining("cursor=cursor_abc"));
  });

  it("does not show pagination when nextCursor is null", async () => {
    mockRequireUser.mockResolvedValue(FAKE_USER);
    mockListTournaments.mockResolvedValue({ items: SAMPLE_ITEMS, nextCursor: null });

    render(await TournamentsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("link", { name: /load more/i })).not.toBeInTheDocument();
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
  const href = screen.getByRole("link", { name: /load more/i }).getAttribute("href")!;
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
  expect(screen.getByRole("searchbox")).toHaveAttribute(
    "placeholder",
    "Tournament name, game or ID",
  );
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
