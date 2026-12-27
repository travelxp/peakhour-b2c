import type { ReactNode } from "react";

/** A short key/value list in a card, for the hero art of a page with no picture (a comparison, a guide, a hub). */
export function KitFacts({ title, facts, className }: { title: string; facts: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <aside aria-label={title} className={className ? `kit-box kit-facts ${className}` : "kit-box kit-facts"}>
      <p className="kick">{title}</p>
      <dl>
        {facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

/** A plain bulleted list in the kit's type. */
export function KitBullets({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul role="list" className={className ? `kit-bul ${className}` : "kit-bul"}>
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

/** A titled card holding a short list (prerequisites, approval boundaries, risks, use cases). */
export function KitListCard({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="kit-box">
      <h3 className="kit-box-h">{title}</h3>
      <KitBullets items={items} />
    </div>
  );
}
