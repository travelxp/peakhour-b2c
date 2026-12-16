import type { ReactNode } from "react";
import type { KitTone } from "./types";

/**
 * One band of a kit page on the shared `.band` rhythm: eyebrow, h2, optional lede, then the body. `tone` is the background:
 * day (plain), tint (the paper stripe) or ink (dark). The id comes first on purpose: pages and tests find a band by `<section id=...`.
 */
export function KitBand({
  id,
  eyebrow,
  title,
  lede,
  tone = "day",
  children,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  lede?: ReactNode;
  tone?: KitTone;
  children?: ReactNode;
}) {
  const cls = tone === "ink" ? "band ink kit-band" : tone === "tint" ? "band paper kit-band kit-tint" : "band kit-band";
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cls}>
      <div className="wrap">
        {eyebrow && <p className="kick">{eyebrow}</p>}
        <h2 id={`${id}-h`} className={eyebrow ? "kit-h" : undefined}>
          {title}
        </h2>
        {lede && <div className="lede kit-lede">{lede}</div>}
        {children != null && <div className="kit-bd">{children}</div>}
      </div>
    </section>
  );
}
