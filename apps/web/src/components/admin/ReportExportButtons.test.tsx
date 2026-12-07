import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportExportButtons } from "./ReportExportButtons";
import { adminActivityQuerySchema } from "@/lib/validation/admin-activity";

afterEach(() => vi.unstubAllGlobals());
describe("filtered report downloads", () => {
  it.each(["PDF", "XLSX"])("sends all selected filters when downloading %s", async (format) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { ok: false, error: { code: "REPORT_UNAVAILABLE", message: "Try again" } },
          { status: 503 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <ReportExportButtons
        source="events"
        search="Cup & Player"
        filters={adminActivityQuerySchema.parse({
          cursor: "current-display-page",
          take: 50,
          startDate: "2026-10-01",
          endDate: "2026-10-23",
          role: ["PLAYER", "REFEREE"],
          status: ["CONFIRMED"],
          activity: ["REGISTERED", "FINALIZED"],
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: `Export ${format}` }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const params = new URL(fetchMock.mock.calls[0]![0] as string, "http://localhost").searchParams;
    expect(params.get("format")).toBe(format.toLowerCase());
    expect(params.get("search")).toBe("Cup & Player");
    expect(params.get("source")).toBe("events");
    expect(params.get("startDate")).toBe("2026-10-01");
    expect(params.get("endDate")).toBe("2026-10-23");
    expect(params.getAll("role")).toEqual(["PLAYER", "REFEREE"]);
    expect(params.getAll("status")).toEqual(["CONFIRMED"]);
    expect(params.getAll("activity")).toEqual(["REGISTERED", "FINALIZED"]);
    expect(params.has("cursor")).toBe(false);
    expect(params.has("take")).toBe(false);
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
  });
});
