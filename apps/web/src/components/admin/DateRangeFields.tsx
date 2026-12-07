import type { DateRange } from "@/lib/validation/date-range";

export function DateRangeFields({ startDate, endDate }: DateRange) {
  return (
    <>
      {(
        [
          ["startDate", "Created from (UTC)", startDate],
          ["endDate", "Created through (UTC)", endDate],
        ] as const
      ).map(([name, label, value]) => (
        <label key={name} className="text-sm text-on-surface">
          {label}
          <input
            type="date"
            name={name}
            defaultValue={value ?? ""}
            className="mt-2 block w-full rounded border border-outline-variant bg-surface p-2 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
          />
        </label>
      ))}
    </>
  );
}
