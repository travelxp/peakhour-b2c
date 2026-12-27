import { KitCards, type KitCard } from "@/components/concept/kit";
import { StatusChip } from "./capability-status";
import type { PlatformItem } from "./content-types";

/**
 * One card per surface the thing runs on, each with its OWN status: a live Shopify build says nothing about
 * WooCommerce, so the chooser never shows one chip for all of them. A card links only when it has a page.
 * A hub passes `showLimits={false}` and prints every limit once, in its own block, so no card carries a footnote.
 */
export function PlatformChooser({ platforms, showLimits = true }: { platforms: PlatformItem[]; showLimits?: boolean }) {
  const cards: KitCard[] = platforms.map((p) => ({
    title: p.label,
    heading: false,
    chip: <StatusChip status={p.status} />,
    body: p.body,
    meta:
      showLimits && p.limitations && p.limitations.length > 0 ? (
        <>
          <b>Not yet: </b>
          {p.limitations.join("; ")}
        </>
      ) : undefined,
    href: p.href,
    foot: p.href ? `See ${p.label}` : undefined,
  }));
  return <KitCards items={cards} cols={platforms.length >= 3 ? 3 : 2} />;
}
