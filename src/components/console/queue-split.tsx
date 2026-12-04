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
export function QueueSplit<T>({ items, itemKey, renderItem, renderDetail, placeholder = "Pick an item from the list.", selectFirst = true, listLabel = "Queue", className }: {
  items: T[];
  itemKey: (item: T) => string;
  renderItem: (item: T, selected: boolean) => React.ReactNode;
  renderDetail: (item: T) => React.ReactNode;
  placeholder?: React.ReactNode;
  selectFirst?: boolean;
  listLabel?: string;
  className?: string;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const wanted = params?.get("item") ?? null;
  const selected = items.find((i) => itemKey(i) === wanted) ?? (selectFirst ? items[0] : undefined);
  const selectedKey = selected ? itemKey(selected) : undefined;
  const pick = (key: string) => {
    const p = new URLSearchParams(params?.toString() ?? "");
    p.set("item", key);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  return (
    <div data-slot="queue-split" className={cn("grid items-start gap-3.5 lg:grid-cols-[340px_minmax(0,1fr)]", className)}>
      <ul aria-label={listLabel} className="overflow-hidden rounded-lg border bg-card">
        {items.map((it) => {
          const k = itemKey(it);
          const on = k === selectedKey;
          return (
            <li key={k} className="border-t first:border-t-0">
              <button type="button" aria-current={on ? "true" : undefined} onClick={() => pick(k)} className={cn("flex w-full gap-2.5 px-3 py-2.5 text-left text-sm", on && "bg-muted shadow-[inset_3px_0_0_var(--primary)]")}>
                {renderItem(it, on)}
              </button>
            </li>
          );
        })}
      </ul>
      <div data-slot="queue-detail" className="flex min-w-0 flex-col gap-3">{selected ? renderDetail(selected) : placeholder}</div>
    </div>
  );
}
