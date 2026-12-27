import Link from "next/link";
import { safeHref } from "./safe-href";
import type { KitLink } from "./types";

/**
 * The closing band: the yellow `.fin2` of the pillar pages, the headline, and an ink card with one line, the page's primary action and an
 * optional second. The primary is the page's catalog CTA, so the caller passes it already built (withCatalogCta).
 */
export function KitFinal({
  headline,
  body,
  primary,
  secondary,
}: {
  headline: string;
  body: string;
  primary: KitLink;
  secondary?: KitLink;
}) {
  return (
    <section className="fin2 kit-fin" aria-labelledby="cta-h">
      <div className="wrap">
        <h2 id="cta-h">{headline}</h2>
        <div className="jf">
          <p className="kit-fin-p">{body}</p>
          <Link className="btn pk" href={safeHref(primary.href)}>
            {primary.label}
          </Link>
          {secondary && (
            <Link className="btn ln" href={safeHref(secondary.href)}>
              {secondary.label}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
