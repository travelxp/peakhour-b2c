"use client";

import { TrendChart as TrendChartLazy } from "@/components/viz/trend-chart-lazy";
import { cn } from "@/lib/utils";

export type PillarColour = "commerce" | "content" | "growth" | "support" | "presence";

const PILLAR_VAR: Record<PillarColour, string> = {
  commerce: "var(--chart-1)",
  content: "var(--chart-2)",
  growth: "var(--chart-3)",
  support: "var(--chart-4)",
  presence: "var(--chart-5)",
};

export interface ConsoleTrendPoint {
  /** "YYYY-MM-DD" (UTC day). */
  date: string;
  value: number;
  /** Same day in the prior window, aligned by position. Omit when compare is off. */
  prior?: number;
}

/**
 * The T3 chart: an area in the pillar's colour, a dashed prior-window line, and the last point marked. Wraps `components/viz/trend-chart`.
 * `ariaLabel` is required: say what the chart shows and its headline ("Sales by day, up 22% on the 28 days before"); the svg is `role="img"`.
 * Example: `<TrendChart pillar="content" label="Sales" ariaLabel="..." data={rows} valueFormatter={fmt} />`
 */
export function TrendChart({ data, pillar, label, priorLabel = "Prior window", ariaLabel, height = 220, valueFormatter, emptyLabel, className }: {
  data: ConsoleTrendPoint[];
  pillar: PillarColour;
  label: string;
  priorLabel?: string;
  ariaLabel: string;
  height?: number;
  valueFormatter?: (v: number) => string;
  emptyLabel?: string;
  className?: string;
}) {
  const hasPrior = data.some((d) => d.prior !== undefined);
  const rows = data.map((d) => ({ date: d.date, value: d.value, ...(d.prior !== undefined ? { prior: d.prior } : {}) }));
  return (
    <div role="img" aria-label={ariaLabel} data-slot="console-trend-chart" className={cn("w-full", className)}>
      <TrendChartLazy
        data={rows}
        height={height}
        valueFormatter={valueFormatter}
        emptyLabel={emptyLabel}
        series={[
          { key: "value", label, color: PILLAR_VAR[pillar], markLast: true },
          ...(hasPrior ? [{ key: "prior", label: priorLabel, color: "var(--muted-foreground)", dashed: true }] : []),
        ]}
      />
    </div>
  );
}
