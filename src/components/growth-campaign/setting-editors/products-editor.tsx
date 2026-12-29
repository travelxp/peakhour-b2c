"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { Dialog, DialogBackdrop, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";
import { ProductControl } from "@/components/shared/product-control";
import { ProductSelectorBody } from "@/components/shared/product-selector";
import { rememberChosen, useProductChoices, useProductNames, useProductStore } from "@/hooks/use-product-search";
import { useAuth } from "@/providers/auth-provider";
import { SELECTOR_COPY } from "@/lib/product-selector-view";
import { CHIP_CLS, ICON_BTN_CLS, SMALL_BTN_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

/**
 * Products from the store's catalogue, chosen in the one product selector (`shared/product-selector`). `ProductPicker` is the same control for the plan's own
 * product list (the "+ Product" chip), Offers and Ask. It stores `sourceProductId`. The page agent searches and sets it through `ProductControl`.
 * ★A ui-sdk Dialog, not the Radix sheet: the "+ Product" chip sits in a ui-sdk popover (the browser's top layer), where a sheet would open behind it and a press in it would close it.
 */
export function ProductPicker({ label, removeName, value, onChange, disabled, max, onLabels, allow }: { label: string; removeName: (n: string) => string; value: string[]; onChange: (v: string[]) => void; disabled?: boolean; max?: number; /** Hears the names of the products it has seen (Ask answers say the name, not only the id). */ onLabels?: (names: Record<string, string>) => void; /** Lists only the products this says yes to. */ allow?: (id: string) => boolean }) {
  const [open, setOpen] = React.useState(false);
  const store = useProductStore();
  // What the page agent searched for; the choices it can then pick.
  const [asked, setAsked] = React.useState("");
  const choices = useProductChoices(asked, store.merchantId, store.ready);
  // A chosen product keeps its name after the selector is closed.
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  const listed = useProductNames(value, store.namesFrom, store.ready);
  const { business } = useAuth();
  const known: Record<string, string> = { ...listed.names, ...picked };
  // A choice from the store on offer names a saved id only when that is the store the id is read from (ids repeat across stores).
  for (const c of choices) if (!value.includes(c.sourceProductId) || store.namesFrom === store.merchantId) known[c.sourceProductId] ??= c.title;
  const labels = JSON.stringify(known);
  React.useEffect(() => { onLabels?.(JSON.parse(labels) as Record<string, string>); }, [labels, onLabels]);
  const failed = listed.failed || store.failed;
  const nameOf = (id: string) => known[id] ?? SELECTOR_COPY.unnamed(value.indexOf(id) + 1, failed ? "name not read" : listed.loading ? "reading name" : "no longer listed");
  const offered = choices.map((c) => c.sourceProductId).filter((id) => !allow || allow(id));
  /** New picks keep the name seen and the store they came from. */
  const choose = (ids: string[], seen: Array<{ sourceProductId: string; title: string }>) => {
    const added = seen.filter((c) => ids.includes(c.sourceProductId) && !value.includes(c.sourceProductId));
    rememberChosen(business?._id, added.map((c) => c.sourceProductId), store.merchantId);
    setPicked((k) => ({ ...k, ...Object.fromEntries(added.map((c) => [c.sourceProductId, c.title])) }));
  };
  return (
    <ProductControl aria-label={label} className="flex flex-wrap items-center gap-1.5" value={value} items={[...new Set([...value, ...offered])].map((id) => ({ value: id, label: nameOf(id) }))} disabled={disabled} max={max} // ★The page agent reads the value back at once: it has to be the new one by the time this returns.
      onValueChange={(ids) => flushSync(() => { choose(ids, choices); onChange(ids); })} onSearch={setAsked}>
      {value.map((id) => (
        <span key={id} className={CHIP_CLS}>
          {nameOf(id)}
          <button type="button" aria-label={removeName(nameOf(id))} className={ICON_BTN_CLS} disabled={disabled} onClick={() => onChange(value.filter((x) => x !== id))}><XIcon aria-hidden="true" className="size-3" /></button>
        </span>
      ))}
      {failed && value.some((id) => !known[id]) && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          {SELECTOR_COPY.namesUnreadable}
          <button type="button" className={SMALL_BTN_CLS} onClick={() => (store.failed ? store.retry() : listed.retry())}>{SELECTOR_COPY.tryAgain}</button>
        </p>
      )}
      <Dialog open={open} onOpenChange={(o) => setOpen(o)}>
        <DialogTrigger className={`${SMALL_BTN_CLS} gap-1`} aria-label={`${SELECTOR_COPY.title}: ${label}`} disabled={disabled}>
          {SELECTOR_COPY.title}
          <ChevronDownIcon aria-hidden="true" className="size-4 opacity-60" />
        </DialogTrigger>
        <DialogBackdrop className="fixed inset-0 z-50 bg-black/40" />
        <DialogContent className="fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border bg-background p-4 text-foreground shadow-lg">
          <DialogTitle className="text-base font-semibold">{SELECTOR_COPY.title}</DialogTitle>
          <DialogDescription className="sr-only">{label}</DialogDescription>
          {open && store.failed && (
            <p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              {SELECTOR_COPY.unreadable}
              <button type="button" className={SMALL_BTN_CLS} onClick={store.retry}>{SELECTOR_COPY.tryAgain}</button>
            </p>
          )}
          {open && !store.failed && !store.ready && <p role="status" className="text-sm text-muted-foreground">{SELECTOR_COPY.loading}</p>}
          {open && store.ready && (
            <ProductSelectorBody
              merchantId={store.merchantId}
              storeName={store.name}
              idOf={(i) => i.sourceProductId}
              selected={value}
              max={max}
              allow={allow}
              onCancel={() => setOpen(false)}
              onUse={(ids, seen) => {
                choose(ids, seen);
                onChange(ids);
                setOpen(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </ProductControl>
  );
}

export function ProductsEditor({ row, channel, value, onChange, disabled }: EditorProps<string[]>) {
  return <ProductPicker label={controlName(channel, row)} removeName={(n) => controlName(channel, row, `remove ${n}`)} value={value ?? []} onChange={onChange} disabled={disabled} max={row.bounds?.maxItems} />;
}
