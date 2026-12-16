import Link from "next/link";
import type { ReactNode } from "react";
import { safeHref } from "./safe-href";

export type KitCard = {
  title: string;
  body?: ReactNode;
  meta?: ReactNode;
  /** A status chip or a small tag, top right. */
  chip?: ReactNode;
  /** A small line at the foot (the pillar a card belongs to). */
  foot?: ReactNode;
  /** A card with an href is one link; without one it is plain text. */
  href?: string;
  /** What the title is: a heading (h3, the default), or a plain bold line for a card that is a link. */
  heading?: boolean;
  /** The heading level when the title is a heading: 3 (default) under a band's h2, 2 for a grid that is a page's first headings. */
  level?: 2 | 3;
};

/**
 * How many columns a card grid has: `2`, `3` or `4` from the desktop width; every grid is one column on a phone and two from 640px.
 * A last odd card spans the row wherever the grid has two columns, so no row ends on a lone card.
 */
export function kitCols(count: number, cols?: 2 | 3 | 4): "c2" | "c3" | "c4" {
  if (cols) return `c${cols}` as "c2" | "c3" | "c4";
  if (count % 3 === 0) return "c3";
  if (count % 4 === 0) return "c4";
  return "c2";
}

function Body({ c, linked }: { c: KitCard; linked: boolean }) {
  const T = c.heading === false ? "span" : c.level === 2 ? "h2" : "h3";
  return (
    <>
      <span className="kit-card-t">
        <T className="kit-card-n">{c.title}</T>
        {c.chip && <span className="kit-card-c">{c.chip}</span>}
      </span>
      {c.body && <span className="kit-card-b">{c.body}</span>}
      {c.meta && <span className="kit-card-m">{c.meta}</span>}
      {(c.foot || linked) && (
        <span className="kit-card-f">
          {c.foot && <span>{c.foot}</span>}
          {linked && (
            <span className="kit-arr" aria-hidden="true">
              →
            </span>
          )}
        </span>
      )}
    </>
  );
}

/** A grid of cards: title, body, a status chip, a link. The one card of the kit; every list of things uses it. */
export function KitCards({
  items,
  cols,
  compact = false,
  label,
}: {
  items: KitCard[];
  cols?: 2 | 3 | 4;
  compact?: boolean;
  label?: string;
}) {
  const c = kitCols(items.length, cols);
  return (
    <ul role="list" aria-label={label} className={`kit-cards kit-${c} kit-span${compact ? " kit-compact" : ""}`}>
      {items.map((it, i) => (
        <li key={`${it.href ?? "card"}-${it.title}-${i}`}>
          {it.href ? (
            <Link href={safeHref(it.href)} className="kit-card kit-card-link">
              <Body c={it} linked />
            </Link>
          ) : (
            <div className="kit-card">
              <Body c={it} linked={false} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
