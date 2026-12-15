import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Cta } from "./content-types";
import { wrap } from "./kx-styles";
import { safeHref } from "./safe-href";

/** The closing band of the concept: a yellow band, the headline, and an ink card with one line and the page's primary action and an optional second. */
export function CtaBand({
  headline,
  body,
  primary,
  secondary,
}: {
  headline: string;
  body: string;
  primary: Cta;
  secondary?: Cta;
}) {
  return (
    <section aria-labelledby="cta-h" className="kx-fin">
      <div className={`${wrap} kx-fin-in`}>
        <h2 id="cta-h" className="text-balance">
          {headline}
        </h2>
        <div className="kx-jf">
          <p className="text-lg">{body}</p>
          <Link href={safeHref(primary.href)} className="kx-btn kx-pk group">
            {primary.label}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
          </Link>
          {secondary && (
            <Link href={safeHref(secondary.href)} className="kx-btn kx-ln">
              {secondary.label}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
