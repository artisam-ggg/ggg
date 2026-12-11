"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const serverTimeZone = () => "UTC";

/**
 * Hidden `tz` for the dashboard's GET filter form: deadline dates are calendar
 * days in this zone (#434). Keeps the zone from the URL so paging is stable;
 * otherwise uses the viewer's browser zone.
 */
export function TimeZoneField({ value }: { value?: string }) {
  const detected = useSyncExternalStore(subscribe, browserTimeZone, serverTimeZone);
  const timeZone = value || detected;
  return (
    <>
      <input type="hidden" name="tz" value={timeZone} />
      <span className="text-xs text-on-surface-variant">
        Dates are whole days in <span className="font-medium text-on-surface">{timeZone}</span>,
        start and end included.
      </span>
    </>
  );
}
