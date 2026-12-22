import Link from "next/link";
import type { ReactNode } from "react";
import { safeHref } from "./safe-href";
import type { KitLink } from "./types";

/** The breadcrumb trail of a kit page. The last crumb is the current page; fewer than two crumbs draw nothing. */
export function KitCrumbs({ crumbs }: { crumbs: KitLink[] }) {
  if (crumbs.length < 2) return null;
  return (
    <nav aria-label="Breadcrumb" className="kit-crumbs">
      <ol>
        {crumbs.map((c, i) => (
          <li key={c.href}>
            {i === crumbs.length - 1 ? (
              <span aria-current="page">{c.label}</span>
            ) : (
              <Link href={safeHref(c.href)}>{c.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * The first screen of a kit page, the look of the pillar pages' hero: a kicker (with an optional status chip), the page's only h1,
 * the direct answer under it, one primary and one secondary action, and an optional art slot (two columns from 900px; one
 * column, never a grid with an empty half, without art).
 */
export function KitHero({
  crumbs,
  kicker,
  status,
  h1,
  lede,
  primary,
  secondary,
  note,
  art,
}: {
  /** Usually <KitCrumbs/>, or the SEO Breadcrumbs (which add the JSON-LD). */
  crumbs?: ReactNode;
  kicker: string;
  /** A chip beside the kicker (for a page that is beta or coming soon). */
  status?: ReactNode;
  h1: string;
  lede: string;
  primary?: KitLink;
  secondary?: KitLink;
  note?: ReactNode;
  art?: ReactNode;
}) {
  return (
    <section className={art ? "kit-hero kit-hero-art" : "kit-hero"} aria-labelledby="hero-h">
      <div className="wrap kit-hero-in">
        <div className="kit-hero-t">
          {crumbs}
          <p className="kick">
            {kicker}
            {status}
          </p>
          <h1 id="hero-h">{h1}</h1>
          <p className="lede">{lede}</p>
          {note && <div className="kit-note">{note}</div>}
          {(primary || secondary) && (
            <div className="cta kit-cta">
              {primary && (
                <Link className="btn pk" href={safeHref(primary.href)}>
                  {primary.label}
                </Link>
              )}
              {secondary && (
                <Link className="btn ln" href={safeHref(secondary.href)}>
                  {secondary.label}
                </Link>
              )}
            </div>
          )}
        </div>
        {art && <div className="kit-hero-a">{art}</div>}
      </div>
    </section>
  );
}
