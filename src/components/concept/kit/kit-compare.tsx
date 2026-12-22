import type { ReactNode } from "react";

export type KitCompareColumn = { key: string; label: ReactNode };
export type KitCompareRow = { header: ReactNode; cells: Record<string, ReactNode> };

/**
 * A comparison table: one row header per row, one column per column, a visually hidden caption. Under 760px the table keeps its
 * width and scrolls sideways inside its own region (focusable, labelled), so no cell is cut and the page itself never scrolls.
 */
export function KitCompare({
  caption,
  corner = "What we compared",
  columns,
  rows,
}: {
  caption: string;
  corner?: string;
  columns: KitCompareColumn[];
  rows: KitCompareRow[];
}) {
  return (
    <div className="kit-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table className="kit-table">
        <caption className="kit-sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{corner}</th>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <th scope="row">{r.header}</th>
              {columns.map((c) => (
                <td key={c.key}>{r.cells[c.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
