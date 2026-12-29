"use client";

/**
 * ★THE ONE PRODUCT SELECTOR (approved drawing 2026-12-29, prototype #studio-make "make-picker"): Studio, Offers, Campaigns and Ask all choose products here.
 * The view is drawn from what it is told so every state can be rendered and tested on its own; `ProductSelectorBody` joins it to the search and holds the
 * picks until "Use N products". Plain words become filters the merchant can see and remove. Nothing is charged unless "Understand this for me" is pressed.
 */
import { useEffect, useState } from "react";
import { Check, ImageOff, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/dashboard/query-error";
import { MediaImage } from "@/components/shared/media-image";
import { RefusalNote } from "@/components/studio/refusal-note";
import { PeaksGlyph } from "@/components/peaks/peaks-glyph";
import { mayHaveRun, useProductSearch, type ProductSearchStatus } from "@/hooks/use-product-search";
import type { ProductFilters, ProductSearchItem } from "@/lib/api/product-search";
import { ApiError } from "@/lib/api";
import { studioRefusal, type StudioRefusal } from "@/lib/studio-flow";
import { shownPeaks } from "@/lib/studio-peaks";
import { filterChips, hasFilters, isSmallPhoto, itemMeta, noMatchText, SELECTOR_COPY as C } from "@/lib/product-selector-view";
import { cn } from "@/lib/utils";

export interface ProductSelectorViewProps {
  status: ProductSearchStatus;
  items: ProductSearchItem[];
  /** The id this surface stores: `productId` (Studio) or `sourceProductId` (offers, campaigns, Ask). */
  idOf: (item: ProductSearchItem) => string;
  selected: string[];
  max?: number;
  onToggle: (item: ProductSearchItem) => void;
  query: string;
  onQuery: (q: string) => void;
  searching?: boolean;
  /** A paid read is in flight: the box and chips are held. */
  locked?: boolean;
  /** Pages read so far (for the words when an `allow` list hides them all). */
  pages?: number;
  fetchingMore?: boolean;
  matched?: number;
  total?: number;
  understood: ProductFilters;
  currency?: string;
  onRemoveFilter: (without: ProductFilters) => void;
  onClearAll: () => void;
  /** Lists only the products this says yes to (the server's counts would then be of another list, so they are left out). */
  allow?: (id: string) => boolean;
  onRetry: () => void;
  hasMore?: boolean;
  onLoadMore?: () => void;
  moreFailed?: boolean;
  understandOffer?: { peaks?: number; pending: boolean };
  onUnderstand?: () => void;
  understandError?: unknown;
  readNothing?: boolean;
  /** "for this picture" and the like, after the chosen count. */
  chosenSuffix?: string;
  /** The last pick was refused because the limit is reached. */
  overLine?: string;
  /** Studio: the small-photo mark, and its own words when there are no products. */
  studio?: boolean;
  importing?: boolean;
  importStopped?: string;
  offlineWhat?: string;
  /** The store whose products these are, when the business has more than one. */
  storeName?: string;
}

/** The api writes these for the merchant; the rest have Studio's own words and next step (Add Peaks, Choose a plan, Try again). */
function readingRefusal(error: unknown): StudioRefusal {
  const code = error instanceof ApiError ? error.code : "NETWORK";
  if (error instanceof ApiError && (code === "NOT_RELEASED" || code === "NOT_AUTHORISED" || code === "ALREADY_DONE")) return { code, tone: "error", text: error.message };
  // ★The press may have been read and charged (no answer, a server fault, still running): never "you weren't charged". Pressing again sends the same key.
  if (mayHaveRun(error)) return { code, tone: "error", text: C.lost, action: "retry" };
  return studioRefusal(error);
}

export function ProductSelectorView(p: ProductSelectorViewProps) {
  const rows = p.allow ? p.items.filter((i) => p.allow!(p.idOf(i))) : p.items;
  const chips = filterChips(p.understood, p.currency);
  const filtered = hasFilters(p.understood) || !!p.query.trim();
  const ready = p.status === "ready";
  // With an allow list, a page it hides entirely is read past (the body does that); what is left to say is why there is still nothing.
  const hidden = !!p.allow && ready && !p.searching && rows.length === 0 && (p.items.length > 0 || !!p.hasMore);
  const reading = ready && rows.length === 0 && (!!p.searching || (hidden && !!p.hasMore && !p.moreFailed && (p.pages ?? 0) < ALLOW_PAGES));
  const nothing = ready && !p.searching && rows.length === 0 && !p.hasMore && !hidden;
  const held = !!p.searching || !!p.locked;
  const counts = !p.allow && ready && !p.searching && p.matched !== undefined && p.total !== undefined ? C.matchLine(p.matched, p.total) : null;
  const refusal = p.understandError ? readingRefusal(p.understandError) : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-slot="product-selector">
      <div className="space-y-1">
        {p.storeName && <p className="text-sm text-muted-foreground">{C.fromStore(p.storeName)}</p>}
        <p className="text-sm font-medium" aria-hidden="true">{C.searchLabel(p.total)}</p>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={p.query} maxLength={200} readOnly={p.locked} aria-busy={p.locked || undefined} onChange={(e) => p.onQuery(e.target.value)} aria-label={C.searchLabel(p.total)} className="h-11 ps-9" />
        </div>
        <p className="text-xs text-muted-foreground">{C.help}</p>
      </div>
      {chips.length > 0 && (
        <div role="group" aria-label="What was understood" className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">{C.understoodAs}</span>
          {chips.map((c) => (
            <Button key={c.key} type="button" size="sm" variant="secondary" className="rounded-full" aria-label={C.removeFilter(c.label)} disabled={held} onClick={() => p.onRemoveFilter(c.without)}>
              {c.label} <span aria-hidden="true">×</span>
            </Button>
          ))}
          <Button type="button" size="sm" variant="ghost" className="rounded-full" disabled={held} onClick={p.onClearAll}>
            {C.clearAll}
          </Button>
        </div>
      )}
      {p.importing && <p className="text-sm text-muted-foreground">{C.importing}</p>}
      {p.importStopped && <p className="text-sm text-muted-foreground">{p.importStopped}</p>}
      {p.status === "loading" && (
        <div aria-busy="true" aria-label={C.loading} className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 rounded-lg" />
          ))}
        </div>
      )}
      {reading && (
        <div role="status" aria-label={C.searching} className="space-y-2">
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
        </div>
      )}
      {hidden && !reading && !p.moreFailed && (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm">{p.hasMore ? C.noneAllowedYet(p.items.length) : C.noneAllowed}</p>
      )}
      {p.status === "offline" && <QueryError what={p.offlineWhat ?? "your products"} kind="offline" />}
      {p.status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-4 text-sm">
          {C.unreadable}
          <Button type="button" size="sm" variant="outline" onClick={p.onRetry}>
            {C.tryAgain}
          </Button>
        </div>
      )}
      {ready && rows.length > 0 && (
        <ul aria-label="Products" aria-busy={p.searching || undefined} className="space-y-1.5">
          {rows.map((item) => {
            const on = p.selected.includes(p.idOf(item));
            const meta = itemMeta(item);
            return (
              <li key={item.productId}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => p.onToggle(item)}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-lg border bg-card p-1.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    on && "border-primary ring-1 ring-primary",
                  )}
                >
                  <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                    {item.photo?.url ? (
                      <MediaImage src={item.photo.url} alt="" width={item.photo.width ?? 88} height={item.photo.height ?? 88} className="size-full object-cover" />
                    ) : (
                      <ImageOff aria-hidden="true" className="size-4 text-muted-foreground" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium">{item.title}</span>
                    {meta && <span className="block text-xs text-muted-foreground">{meta}</span>}
                  </span>
                  {p.studio && isSmallPhoto(item.photo) && <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs text-warning-on-tint">{C.smallPhoto}</span>}
                  <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium", on && "border-primary bg-primary text-primary-foreground")}>
                    {on && <Check aria-hidden="true" className="size-3" />}
                    {on ? C.chosen : C.choose}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {nothing && filtered && (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm">
          <p className="font-medium">{C.noMatch}</p>
          <p className="text-muted-foreground">{noMatchText(p.understood, p.currency)}</p>
        </div>
      )}
      {nothing && !filtered && !p.importing && (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm">
          <p className="font-medium">{C.noProducts}</p>
          <p className="text-muted-foreground">{p.studio ? C.noProductsStudio : C.noProductsOther}</p>
        </div>
      )}
      {ready && !reading && p.hasMore && p.onLoadMore && (
        <Button type="button" variant="outline" className="h-11 self-center" onClick={p.onLoadMore}>
          {p.moreFailed ? C.tryAgain : C.showMore}
        </Button>
      )}
      {ready && p.understandOffer && p.onUnderstand && (
        <Button type="button" variant="outline" className="h-11 self-start" disabled={p.understandOffer.pending} onClick={p.onUnderstand}>
          {p.understandOffer.pending ? (
            C.understanding
          ) : p.understandOffer.peaks !== undefined ? (
            <span className="inline-flex items-center gap-1">
              {C.understand} · <PeaksGlyph size={14} /> {shownPeaks(p.understandOffer.peaks)} Peaks
            </span>
          ) : (
            C.understand
          )}
        </Button>
      )}
      {/* Try again is a charged press: only beside the priced button. */}
      {refusal && <RefusalNote refusal={refusal} onRetry={p.understandOffer ? p.onUnderstand : undefined} />}
      {p.readNothing && <p role="status" className="text-sm text-muted-foreground">{C.nothingRead}</p>}
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {[counts, `${C.chosenOf(p.selected.length, p.max)}${p.chosenSuffix ? ` ${p.chosenSuffix}` : ""}`].filter(Boolean).join(" · ")}
        {p.overLine && <span className="block text-foreground">{p.overLine}</span>}
      </p>
    </div>
  );
}

export interface ProductSelectorBodyProps {
  idOf: (item: ProductSearchItem) => string;
  selected: string[];
  max?: number;
  /** The picks, and every product seen while picking (so a caller can name them). */
  onUse: (ids: string[], seen: ProductSearchItem[]) => void;
  onCancel: () => void;
  allow?: (id: string) => boolean;
  withPhoto?: boolean;
  studio?: boolean;
  chosenSuffix?: string;
  overText?: (max: number) => string;
  /** The footer button's words; "Use N products" unless the caller carries on to another step. */
  useLabel?: (n: number) => string;
  /** At least one product must be chosen (a step that cannot carry on empty). */
  requireOne?: boolean;
  importing?: boolean;
  importStopped?: string;
  /** The store whose products are listed (Offers, Campaigns, Ask); Studio names none. */
  merchantId?: string;
  storeName?: string;
}

/** The most pages read by itself while an allow list hides every row. */
export const ALLOW_PAGES = 10;

/** The search joined to the view. Mounted only while the selector is open, so the picks start from `selected` and Cancel drops them. */
export function ProductSelectorBody(p: ProductSelectorBodyProps) {
  const search = useProductSearch({ withPhoto: p.withPhoto, watching: p.importing, merchantId: p.merchantId, limit: p.allow ? 100 : undefined });
  const [picks, setPicks] = useState<string[]>(p.selected);
  const [over, setOver] = useState(false);
  const [seen, setSeen] = useState<Record<string, ProductSearchItem>>({});

  const { allow, idOf } = p;
  const allHidden = !!allow && search.status === "ready" && !search.searching && !search.items.some((i) => allow(idOf(i)));
  const readOn = allHidden && search.hasMore && !search.fetchingMore && !search.moreFailed && search.pages < ALLOW_PAGES;
  const { loadMore } = search;
  useEffect(() => {
    if (readOn) loadMore();
  });

  const toggle = (item: ProductSearchItem) => {
    const id = p.idOf(item);
    setSeen((s) => ({ ...s, [id]: item }));
    if (picks.includes(id)) {
      setOver(false);
      setPicks(picks.filter((x) => x !== id));
    } else if (p.max !== undefined && picks.length >= p.max) {
      setOver(true);
    } else {
      setOver(false);
      setPicks([...picks, id]);
    }
  };
  const use = () => {
    const all = { ...seen, ...Object.fromEntries(search.items.map((i) => [p.idOf(i), i])) };
    p.onUse(picks, Object.values(all));
  };
  // Nothing to use: with nothing chosen before either, the button would do nothing.
  const off = picks.length === 0 && (p.requireOne || p.selected.length === 0);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <ProductSelectorView
          status={search.status}
          items={search.items}
          idOf={p.idOf}
          selected={picks}
          max={p.max}
          onToggle={toggle}
          query={search.query}
          onQuery={search.setQuery}
          searching={search.searching}
          locked={search.locked}
          pages={search.pages}
          fetchingMore={search.fetchingMore}
          matched={search.matched}
          total={search.total}
          understood={search.understood}
          currency={search.currency}
          onRemoveFilter={search.removeFilter}
          onClearAll={search.clearAll}
          allow={p.allow}
          onRetry={search.refetch}
          hasMore={search.hasMore}
          onLoadMore={search.loadMore}
          moreFailed={search.moreFailed}
          understandOffer={search.understandOffer}
          onUnderstand={search.understand}
          understandError={search.understandError}
          readNothing={search.readNothing}
          chosenSuffix={p.chosenSuffix}
          overLine={over && p.max !== undefined ? (p.overText ?? ((n) => `You can pick up to ${n}.`))(p.max) : undefined}
          studio={p.studio}
          storeName={p.storeName}
          importing={p.importing}
          importStopped={p.importStopped}
        />
      </div>
      <div className="flex flex-wrap gap-2 pb-[env(safe-area-inset-bottom)]">
        <Button type="button" className="h-11 flex-1" disabled={off} onClick={use}>
          {(p.useLabel ?? C.use)(picks.length)}
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={p.onCancel}>
          {C.cancel}
        </Button>
      </div>
    </>
  );
}
