import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TimeZoneField } from "./TimeZoneField";

function hiddenTz(container: HTMLElement) {
  return container.querySelector('input[type="hidden"][name="tz"]') as HTMLInputElement;
}

describe("TimeZoneField", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the timezone the current results were filtered with", () => {
    const { container } = render(<TimeZoneField value="Asia/Manila" />);
    expect(hiddenTz(container)).toHaveValue("Asia/Manila");
    expect(screen.getByText(/Asia\/Manila/)).toBeInTheDocument();
  });

  it("uses the browser timezone when the URL has none", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "America/New_York",
    } as Intl.ResolvedDateTimeFormatOptions);
    const { container } = render(<TimeZoneField />);
    expect(hiddenTz(container)).toHaveValue("America/New_York");
    expect(screen.getByText(/America\/New_York/)).toBeInTheDocument();
  });
});
