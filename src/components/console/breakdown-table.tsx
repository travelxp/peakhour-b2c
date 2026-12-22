"use client";

import * as React from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BreakdownColumn<R> {
  key: string;
  header: string;
  /** Numbers are right-aligned with tabular-nums. */
  numeric?: boolean;
  /** Cell content; defaults to `String(row[key])`. */
  render?: (row: R) => React.ReactNode;
  /** Sort value; the column is sortable when this is set (or when `numeric`, which reads `row[key]`). */
  sortValue?: (row: R) => number | string | null | undefined;
  /**
   * A group of rows that never mix in this column's sort: groups are kept in this order (lower first) in BOTH directions, and `sortValue` orders rows only inside a group
   * (a lead and an order are different units: a lead row stays below the order rows whether the column is ascending or descending).
   */
  group?: (row: R) => number;
}

export interface BreakdownSeg {
  key: string;
  label: string;
}

/** Sort rows by a column; stable, nulls last. Exported for tests. */
export function sortRows<R>(rows: R[], col: BreakdownColumn<R> | undefined, dir: "asc" | "desc"): R[] {
  if (!col) return rows;
  const get = col.sortValue ?? ((r: R) => (r as Record<string, unknown>)[col.key] as number | string);
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, v: get(r) as number | string | null | undefined, g: col.group ? col.group(r) : 0 }))
    .sort((a, b) => {
      if (a.g !== b.g) return a.g - b.g;
      const an = a.v == null, bn = b.v == null;
      if (an || bn) return an === bn ? a.i - b.i : an ? 1 : -1;
      if (a.v === b.v) return a.i - b.i;
      return (a.v! < b.v! ? -1 : 1) * sign;
    })
    .map((x) => x.r);
}

/**
 * A sortable table with numbers right-aligned and an optional segment switch ("By channel | By post | By kind").
 * Controlled seg: pass `segs`, `seg` and `onSeg` (the page keeps it in the URL if it wants). Click a sortable header to sort; the current sort is announced via `aria-sort`.
 * Example: `<BreakdownTable caption="Sales by channel" columns={cols} rows={rows} rowKey={(r) => r.id} />`
 */
export function BreakdownTable<R>({ caption, columns, rows, rowKey, segs, seg, onSeg, initialSort, empty, footer }: {
  caption: string;
  columns: BreakdownColumn<R>[];
  rows: R[];
  rowKey: (row: R) => string;
  segs?: BreakdownSeg[];
  seg?: string;
  onSeg?: (key: string) => void;
  initialSort?: { key: string; dir: "asc" | "desc" };
  /** Shown instead of the table when there are no rows. */
  empty?: React.ReactNode;
  /** A last "Total" row: its cells run left to right over the columns, each taking `span` columns (default 1). Not sorted with the rows. */
  footer?: Array<{ content: React.ReactNode; span?: number; numeric?: boolean }>;
}) {
  const [sort, setSort] = React.useState(initialSort);
  const sorted = React.useMemo(() => sortRows(rows, columns.find((c) => c.key === sort?.key), sort?.dir ?? "desc"), [rows, columns, sort]);
  const canSort = (c: BreakdownColumn<R>) => !!c.sortValue || !!c.numeric;
  const toggle = (c: BreakdownColumn<R>) => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === "desc" ? "asc" : "desc" } : { key: c.key, dir: c.numeric ? "desc" : "asc" }));
  return (
    <div className="space-y-2" data-slot="breakdown-table">
      {segs && segs.length > 0 && (
        <div role="group" aria-label={`${caption}: group by`} className="inline-flex overflow-hidden rounded-lg border bg-card text-sm">
          {segs.map((s) => (
            <button key={s.key} type="button" aria-pressed={seg === s.key} onClick={() => onSeg?.(s.key)} className={cn("border-r px-2.5 py-1 last:border-r-0", seg === s.key && "bg-primary text-primary-foreground")}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {rows.length === 0 && empty && !footer ? (
        empty
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[35rem] border-collapse text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((c) => {
                  const active = sort?.key === c.key;
                  return (
                    <th key={c.key} scope="col" aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined} className={cn("whitespace-nowrap border-b bg-muted px-3 py-2 text-micro font-semibold text-muted-foreground", c.numeric ? "text-right" : "text-left")}>
                      {canSort(c) ? (
                        <button type="button" onClick={() => toggle(c)} className="inline-flex items-center gap-1">
                          {c.header}
                          {active && (sort!.dir === "asc" ? <ArrowUp aria-hidden className="size-3" /> : <ArrowDown aria-hidden className="size-3" />)}
                        </button>
                      ) : (
                        c.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && empty && (
                <tr>
                  <td colSpan={columns.length}>{empty}</td>
                </tr>
              )}
              {sorted.map((row) => (
                <tr key={rowKey(row)} className="border-b last:border-b-0">
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-2 align-middle", c.numeric && "text-right tabular-nums")}>
                      {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {footer && (
              <tfoot>
                <tr className="border-t bg-muted/40 font-semibold" data-slot="breakdown-total">
                  {footer.map((f, i) => (
                    <td key={i} colSpan={f.span} className={cn("px-3 py-2 align-middle", f.numeric && "text-right tabular-nums")}>
                      {f.content}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
