"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * T2 work queue: a 340px list beside a detail pane (stacked on mobile). The selected row is kept in `?item=`.
 * `renderItem` draws a row's content (title, meta, time); the split wraps it in a button with `aria-current`.
 * No item selected shows the first one (when `selectFirst`, default) or `placeholder`.
 * Example: `<QueueSplit items={threads} itemKey={(t) => t.id} renderItem={(t) => <b>{t.name}</b>} renderDetail={(t) => <Thread t={t} />} />`
 */
export function QueueSplit<T>({ items, itemKey, renderItem, renderDetail, placeholder = "Pick an item from the list.", selectFirst = true, listLabel = "Queue", className, listHeader, listFooter, listClassName, detailClassName, selectedKey: controlledKey, renderUnlisted, groupHeading, itemParam = "item", strict = false, held }: {
  items: T[];
  itemKey: (item: T) => string;
  renderItem: (item: T, selected: boolean) => React.ReactNode;
  renderDetail: (item: T) => React.ReactNode;
  placeholder?: React.ReactNode;
  selectFirst?: boolean;
  listLabel?: string;
  className?: string;
  /** Additive (L2): states above the rows (loading, error, empty) and below them (Show more). When set the list column wraps the `<ul>`. */
  listHeader?: React.ReactNode;
  listFooter?: React.ReactNode;
  /** Additive (L2): classes for the list column, e.g. `max-lg:hidden` while a conversation is open on a phone. */
  listClassName?: string;
  detailClassName?: string;
  /** Additive (L2): a caller that reads the selection from more than one address key (`?item=` or an old `?thread=`) passes it here. */
  selectedKey?: string | null;
  /** Additive (L2): the detail for a selected key that is not in `items` (a deep link outside the current filter). */
  renderUnlisted?: (key: string) => React.ReactNode;
  /** Additive (PR-REVIEWS): a heading drawn above a row, or null. Used to group a list ("Needs a careful reply"). */
  groupHeading?: (item: T, index: number) => React.ReactNode;
  /** Additive (SU-UI): the address key a row's press writes, for a page whose selection is `?ticket=` and not `?item=`. */
  itemParam?: string;
  /** Additive (LINKS): a named `?item=` that is not in `items` selects NOTHING (shows `renderUnlisted`) and never falls back to the first row, so a stale link cannot act on a different item. */
  strict?: boolean;
  /** Additive (LINKS): rows a filter or search hides from `items`. A link that names one of them opens it (its detail shows) instead of reading as gone. */
  held?: T[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const wanted = controlledKey !== undefined ? controlledKey : (params?.get(itemParam) ?? null);
  const named = items.find((i) => itemKey(i) === wanted) ?? held?.find((i) => itemKey(i) === wanted);
  // strict: a key that was in the list earlier (the row was just acted on) may fall to the next row; one that never was is a stale link
  const [seen, setSeen] = React.useState<ReadonlySet<string>>(() => new Set());
  React.useEffect(() => {
    if (named && wanted) setSeen((s) => (s.has(wanted) ? s : new Set(s).add(wanted)));
  }, [named, wanted]);
  const stale = strict && Boolean(wanted) && !named && !seen.has(wanted as string);
  const selected = named ?? (selectFirst && !stale ? items[0] : undefined);
  const selectedKey = selected ? itemKey(selected) : undefined;
  const pick = (key: string) => {
    const p = new URLSearchParams(params?.toString() ?? "");
    p.set(itemParam, key);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  const list = (
    <ul aria-label={listLabel} className="overflow-hidden rounded-lg border bg-card">
        {items.map((it, index) => {
          const k = itemKey(it);
          const on = k === selectedKey;
          return (
            <li key={k} className="border-t first:border-t-0">
              {groupHeading?.(it, index) ? <h3 className="bg-muted/40 px-3 py-1.5 text-micro font-medium uppercase tracking-wide text-muted-foreground">{groupHeading(it, index)}</h3> : null}
              <button type="button" aria-current={on ? "true" : undefined} onClick={() => pick(k)} className={cn("flex w-full gap-2.5 px-3 py-2.5 text-left text-sm", on && "bg-muted shadow-[inset_3px_0_0_var(--primary)]")}>
                {renderItem(it, on)}
              </button>
            </li>
          );
        })}
      </ul>
  );
  return (
    <div data-slot="queue-split" className={cn("grid items-start gap-3.5 lg:grid-cols-[340px_minmax(0,1fr)]", className)}>
      <div data-slot="queue-list" className={cn("min-w-0", listClassName)}>
        {listHeader}
        {(items.length > 0 || !(listHeader || listFooter)) && list}
        {listFooter}
      </div>
      <div data-slot="queue-detail" className={cn("flex min-w-0 flex-col gap-3", detailClassName)}>{selected ? renderDetail(selected) : wanted && renderUnlisted ? renderUnlisted(wanted) : placeholder}</div>
    </div>
  );
}
