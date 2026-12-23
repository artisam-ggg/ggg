import { readFileSync } from "node:fs";

export const AUTH_DIR = ".e2e/a11y";
export const FIXTURE_FILE = `${AUTH_DIR}/fixtures.json`;

export type Role = "anonymous" | "organizer" | "admin";
export type FixtureIds = { active: string; finished: string; cancelled: string };

export const storageStateFor = (role: Role) =>
  role === "anonymous" ? { cookies: [], origins: [] } : `${AUTH_DIR}/${role}.json`;

/** Written by setup.ts, so it can only be read once a test is running. */
export const fixtureIds = (): FixtureIds =>
  JSON.parse(readFileSync(FIXTURE_FILE, "utf8")) as FixtureIds;

export type PageCase = {
  name: string;
  deliverable: "D1" | "D2" | "D3" | "D4";
  role: Role;
  path: (ids: FixtureIds) => string;
};

const fixed = (path: string) => () => path;

export const PAGES: PageCase[] = [
  { name: "home", deliverable: "D1", role: "anonymous", path: fixed("/") },
  { name: "login", deliverable: "D1", role: "anonymous", path: fixed("/login") },
  { name: "register", deliverable: "D1", role: "anonymous", path: fixed("/register") },
  {
    name: "forgot password",
    deliverable: "D1",
    role: "anonymous",
    path: fixed("/forgot-password"),
  },
  {
    name: "reset password",
    deliverable: "D1",
    role: "anonymous",
    path: fixed(`/reset-password#token=${"a".repeat(64)}`),
  },
  { name: "account email", deliverable: "D1", role: "organizer", path: fixed("/account") },
  { name: "privacy", deliverable: "D1", role: "anonymous", path: fixed("/privacy") },
  {
    name: "organizer dashboard",
    deliverable: "D2",
    role: "organizer",
    path: fixed("/tournaments"),
  },
  {
    name: "dashboard, no matches",
    deliverable: "D2",
    role: "organizer",
    path: fixed("/tournaments?search=no-such-event"),
  },
  {
    name: "dashboard, invalid filter",
    deliverable: "D2",
    role: "organizer",
    path: fixed("/tournaments?prizeMin=1"),
  },
  {
    name: "create tournament",
    deliverable: "D2",
    role: "organizer",
    path: fixed("/tournaments/new"),
  },
  { name: "discover", deliverable: "D3", role: "anonymous", path: fixed("/discover") },
  {
    name: "discover, no matches",
    deliverable: "D3",
    role: "anonymous",
    path: fixed("/discover?search=no-such-event"),
  },
  {
    name: "discover, invalid filter",
    deliverable: "D3",
    role: "anonymous",
    path: fixed("/discover?feeMin=1"),
  },
  {
    name: "public tournament, active",
    deliverable: "D3",
    role: "anonymous",
    path: (ids) => `/tournaments/${ids.active}`,
  },
  {
    name: "public tournament, cancelled with refunds",
    deliverable: "D3",
    role: "anonymous",
    path: (ids) => `/tournaments/${ids.cancelled}`,
  },
  { name: "my tournaments", deliverable: "D3", role: "anonymous", path: fixed("/participations") },
  {
    name: "own finished tournament, results and reports",
    deliverable: "D4",
    role: "organizer",
    path: (ids) => `/tournaments/${ids.finished}`,
  },
  { name: "notice review", deliverable: "D4", role: "admin", path: fixed("/admin/notices") },
];
