import { KitCards, type KitCard } from "@/components/concept/kit";
import { StatusChip } from "./capability-status";
import type { DirectoryItem } from "./content-types";

/**
 * The cards of a family hub (features, integrations, industries, guides), each with its own status chip when a record
 * gives it one. A card with an `href` is a link; one without is plain text.
 *
 * With `balanced` the columns follow the count, so no row ends on a lone card: a count divisible by three runs in threes from the desktop
 * width; any other count runs in twos. Without it the grid is three columns from the desktop width (four when `compact`).
 * An odd last card spans the row wherever the grid has two columns.
 */
export function DirectoryGrid({ items, balanced = false, compact = false }: { items: DirectoryItem[]; balanced?: boolean; compact?: boolean }) {
  const cards: KitCard[] = items.map((it) => ({
    title: it.title,
    body: it.body,
    meta: it.meta,
    href: it.href,
    heading: false,
    chip:
      it.draft || it.status ? (
        <>
          {it.draft && <span className="chip wait">Draft</span>}
          {it.status && <StatusChip status={it.status} />}
        </>
      ) : undefined,
    foot: it.pillar,
  }));
  const cols = compact && !balanced ? 4 : !balanced ? 3 : items.length % 3 === 0 ? 3 : 2;
  return <KitCards items={cards} cols={cols} compact={compact} />;
}
