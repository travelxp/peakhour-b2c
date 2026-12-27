import Link from "next/link";
import type { ReactNode } from "react";
import { Cimg } from "./img";

export type StripItem = { id: string; name: string; comingSoon: boolean; fallbackIcon: ReactNode };

/** Catalog key (or its prefix) -> the official app logo in public/concept/logos. Unmapped keys use the catalog's own icon. */
const LOGO: [RegExp, string][] = [
  [/^shopify/, "shopify"],
  [/^whatsapp/, "whatsapp"],
  [/^google_business|^gbp/, "gbp"],
  [/^google_ads/, "google-ads"],
  [/^gsc|search_console/, "search-console"],
  [/^meta/, "meta"],
  [/^facebook/, "facebook"],
  [/^instagram/, "instagram"],
  [/^tiktok/, "tiktok"],
  [/^linkedin/, "linkedin"],
  [/^x(_|$)|^twitter/, "x"],
  [/^beehiiv/, "beehiiv"],
  [/^wordpress/, "wordpress"],
  [/^youtube/, "youtube"],
  [/^threads/, "threads"],
];
export const logoFor = (key: string) => LOGO.find(([re]) => re.test(key))?.[1] ?? null;

/**
 * "Plugs into what you already run". The list is the catalog's (published connectors, and which of them are still
 * coming soon), never the artifact's: a connector the catalog marks soon says "soon" here whatever the artifact did.
 * The row scrolls (CSS only; paused under reduced motion) and is repeated once, the repeat hidden from assistive tech.
 */
export function IntegrationStrip({ items }: { items: StripItem[] }) {
  const row = (hidden: boolean) =>
    items.map((i) => {
      const logo = logoFor(i.id);
      return (
        <span key={`${hidden ? "b" : "a"}-${i.id}`} className={i.comingSoon ? "soon" : ""}>
          {logo ? <Cimg className="lgo" src={`logos/${logo}.svg`} w={18} h={18} /> : <span className="lgo-ph">{i.fallbackIcon}</span>}
          {i.name}
          {i.comingSoon ? " · soon" : ""}
        </span>
      );
    });
  return (
    <section className="strip" aria-label="Plugs into what you already run">
      <div className="wrap">
        <p>Plugs into what you already run</p>
        <div className="mq">
          <div className="in">
            {row(false)}
            <span aria-hidden className="mq-copy" style={{ display: "contents" }}>
              {row(true)}
            </span>
          </div>
        </div>
        <Link className="arrow" href="/integrations" style={{ whiteSpace: "nowrap", fontSize: 14.5 }}>
          All integrations →
        </Link>
      </div>
    </section>
  );
}
