"use client";

import { useState } from "react";
import { apiEnvelopeSchema } from "@/lib/api";
import { activityQueryParams, type ActivityFilters } from "@/lib/validation/admin-activity";

export function ReportExportButtons({
  source,
  search = "",
  days = 30,
  filters = {},
}: {
  source: string;
  search?: string;
  days?: number;
  filters?: Partial<ActivityFilters>;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function download(format: "pdf" | "xlsx") {
    setPending(format);
    setError(null);
    try {
      const query = activityQueryParams({ ...filters, search, days });
      query.delete("cursor");
      query.delete("take");
      query.delete("page");
      query.set("source", source);
      query.set("format", format);
      const response = await fetch(`/api/admin/reports/export?${query}`, { cache: "no-store" });
      if (!response.ok) {
        const body = apiEnvelopeSchema.safeParse(await response.json());
        throw new Error(
          body.success && !body.data.ok ? body.data.error.message : "Unable to export this report.",
        );
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `ggg-${source}-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to export this report.");
    } finally {
      setPending(null);
    }
  }
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {(["pdf", "xlsx"] as const).map((format) => (
          <button
            key={format}
            type="button"
            disabled={pending !== null}
            onClick={() => void download(format)}
            className="rounded-lg border border-primary px-4 py-2 text-sm text-primary disabled:opacity-50"
          >
            {pending === format ? "Preparing report..." : `Export ${format.toUpperCase()}`}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-on-surface-variant">
        Exports include all matching records, up to 1,000. Narrow the filters for larger reports.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
