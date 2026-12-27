import type { ReactNode } from "react";

/** A grid of named definitions in cards (a permission and why it is asked, a term and its meaning). `mono` sets the term in the code face. */
export function KitDefs({ items, mono = false }: { items: { term: string; desc: ReactNode }[]; mono?: boolean }) {
  return (
    <dl className={mono ? "kit-defs kit-mono" : "kit-defs"}>
      {items.map((d) => (
        <div key={d.term} className="kit-def">
          <dt>{d.term}</dt>
          <dd>{d.desc}</dd>
        </div>
      ))}
    </dl>
  );
}
