"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useRef, useState } from "react";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { StudioNoPlanProvider } from "@/components/studio/studio-quote";
import { useUrlParam } from "@/components/commerce/use-url-param";
import { FixListing } from "@/components/commerce/fix-listing";
import { useResync, useSyncStatus } from "@/hooks/use-commerce-console";
import { refusalSentence } from "@/lib/api/commerce-console";
import { useCommerceCatalog, LISTING_ISSUE_LABEL, type CatalogItem } from "@/hooks/use-commerce-catalog";
import { useSearchVisibility } from "@/hooks/use-search-visibility";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { atBatchCap } from "@/lib/studio-batch-start";
import { MAX_BATCH_PRODUCTS } from "@/lib/studio-flow";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { stateLabel, isUsableVisibility, caveatFor, headline, windowSentence, type ProductRow, type VisibilityReady } from "@/lib/search-visibility";
import {
  filterProducts,
  listingBand,
  listingPct,
  pageOf,
  productCounts,
  productsCsv,
  visibilityNotReady,
  visibilityTone,
  type ProductFilter,
} from "@/lib/commerce-console";

// Studio's batch start (Pro tools) is its own chunk, kept out of this page's bundle; only the button shows for a person with Pro tools.
const BatchStartFlow = dynamic(() => import("@/components/studio/batch-start").then((m) => m.BatchStartFlow), { ssr: false });
const MakeForSeveralButton = dynamic(() => import("@/components/studio/batch-start").then((m) => m.MakeForSeveralButton), { ssr: false });

const API_PAGE = 100;
const ROWS = 25;

/** The catalogue read for one API page (a hundred products). The header's CSV button and the table share it through the query cache. */
function useCatalogPage() {
  const [page] = useUrlParam("page", "1");
  const n = Math.max(1, Number.parseInt(page, 10) || 1);
  return { n, query: useCommerceCatalog(n, API_PAGE) };
}

/** Header actions: Re-sync (asks the store for its products again; admin only on the api) and the CSV of the products loaded. */
export function ProductsHeaderActions() {
  const { query } = useCatalogPage();
  const money = useCommerceMoney();
  const resync = useResync();
  const sync = useSyncStatus(resync.isSuccess);
  const download = () => {
    if (!query.data) return;
    const csv = productsCsv(query.data.items, (m, c) => money(m, c, { decimals: true }));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "products.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {resync.isError && <span role="alert" className="text-micro text-destructive">{refusalSentence(resync.error, "We could not start a re-sync.")}</span>}
      {!resync.isError && sync.data?.failReason && <span className="text-micro text-destructive">The last sync failed: {sync.data.failReason}</span>}
      <Button variant="outline" disabled={resync.isPending} onClick={() => resync.mutate()}>
        {resync.isPending ? "Starting…" : "Re-sync"}
      </Button>
      <Button variant="outline" disabled={!query.data} onClick={download}>
        Download CSV
      </Button>
    </div>
  );
}

export function ProductsPage() {
  return (
    <CommerceGate name="Products">
      <ProductsBody />
    </CommerceGate>
  );
}

function ProductsBody() {
  const { n: apiPage, query } = useCatalogPage();
  const [filterRaw, setFilter] = useUrlParam("filter", "all");
  const filter: ProductFilter = filterRaw === "needs_work" || filterRaw === "healthy" ? filterRaw : "all";
  const [, setApiPage] = useUrlParam("page", "1");
  const [item, setItem] = useUrlParam("item", "");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(1);
  const [sortHealth, setSortHealth] = useState<"asc" | "desc" | null>(null);
  const visibility = useSearchVisibility(API_PAGE);
  const money = useCommerceMoney();
  const { formatNumber } = useLocale();

  // "Make previews for several" (Studio, Pro tools): a choosing mode with a tick per row, then the one price in a sheet.
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [overCap, setOverCap] = useState(false);
  const [pricing, setPricing] = useState(false);
  const chosenRef = useRef<string[]>([]);
  const setPicks = useCallback((next: string[]) => {
    chosenRef.current = next;
    setChosen(next);
  }, []);
  const toggleChosen = useCallback(
    (id: string) => {
      const cur = chosenRef.current;
      if (cur.includes(id)) {
        setOverCap(false);
        setPicks(cur.filter((x) => x !== id));
      } else if (atBatchCap(cur.length)) {
        setOverCap(true);
      } else {
        setOverCap(false);
        setPicks([...cur, id]);
      }
    },
    [setPicks],
  );

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const counts = useMemo(() => productCounts(items), [items]);
  const rows = useMemo(() => {
    const filtered = filterProducts(items, filter, q);
    if (!sortHealth) return filtered;
    return [...filtered].sort((a, b) => (sortHealth === "asc" ? 1 : -1) * (a.health.qualityScore - b.health.qualityScore));
  }, [items, filter, q, sortHealth]);
  const view = pageOf(rows, shown, ROWS);

  const ready = isUsableVisibility(visibility.data) ? visibility.data : null;
  const byProduct = useMemo(() => new Map<string, ProductRow>((ready?.products ?? []).map((p) => [p.productId, p])), [ready]);

  if (query.isPending) return <LoadingState shape="table" label="Loading your products" />;
  if (!query.data) {
    if (isNoStore(query.error)) return <ConnectStore what="Products" />;
    return <ErrorState what="your products" reason="Nothing was changed." onRetry={() => void query.refetch()} />;
  }
  const data = query.data;
  const selected = items.find((i) => i.productId === item) ?? null;
  const capped = data.total > items.length || apiPage > 1;

  return (
    <div className="flex flex-col gap-3">
      <Toolbar
        chips={[
          { key: "all", label: "All", count: counts.all },
          { key: "needs_work", label: "Needs work", count: counts.needs_work },
          { key: "healthy", label: "Healthy", count: counts.healthy },
        ]}
        value={filter}
        onChange={(k) => {
          setShown(1);
          setFilter(k);
        }}
        search={{ value: q, onChange: (v) => { setQ(v); setShown(1); }, placeholder: "Search products…" }}
        moreFilters={<p className="text-sm text-muted-foreground">Sort the table by listing health with the column heading.</p>}
      />

      {ready ? <VisibilityNote ready={ready} /> : visibility.isError ? <p className="text-micro text-muted-foreground">We couldn&apos;t load your search data just now, so Search visibility shows a dash.</p> : visibility.data ? <p className="text-micro text-muted-foreground">{visibilityNotReady(visibility.data.state)}</p> : null}

      {capped && (
        <p className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
          Showing products {(apiPage - 1) * API_PAGE + 1}–{(apiPage - 1) * API_PAGE + items.length} of {formatNumber(data.total)}.
          <Button size="sm" variant="outline" disabled={apiPage <= 1} onClick={() => { setShown(1); setApiPage(String(apiPage - 1)); }}>‹ Earlier {API_PAGE}</Button>
          <Button size="sm" variant="outline" disabled={apiPage >= data.pages} onClick={() => { setShown(1); setApiPage(String(apiPage + 1)); }}>Next {API_PAGE} ›</Button>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!choosing ? (
          <MakeForSeveralButton
            className="h-9"
            onPress={() => {
              setPicks([]);
              setOverCap(false);
              setChoosing(true);
            }}
          />
        ) : (
          <div role="group" aria-label={STUDIO_COPY.batchStart.catalogSelect} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
            <p role="status" aria-live="polite" className="me-auto text-sm">
              {STUDIO_COPY.batchStart.catalogSelected(chosen.length)}
              {overCap && <span className="block text-muted-foreground">{STUDIO_COPY.batchStart.over(MAX_BATCH_PRODUCTS)}</span>}
            </p>
            <Button type="button" variant="ghost" onClick={() => setChoosing(false)}>{STUDIO_COPY.batchStart.catalogDone}</Button>
            <Button type="button" disabled={chosen.length === 0} onClick={() => setPricing(true)}>{STUDIO_COPY.batchStart.next(chosen.length)}</Button>
          </div>
        )}
      </div>

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="overflow-hidden rounded-lg border bg-card">
          {view.rows.length === 0 ? (
            <div className="p-4"><EmptyState title="No products in this view" text="Change the filter or the search to see more." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Products with listing health and search visibility</caption>
                <thead>
                  <tr className="border-b text-left text-micro text-muted-foreground">
                    {choosing && <th className="w-8 px-3 py-2"><span className="sr-only">{STUDIO_COPY.batchStart.catalogSelect}</span></th>}
                    <th scope="col" className="px-3 py-2 font-medium">Product</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium" aria-sort={sortHealth === "asc" ? "ascending" : sortHealth === "desc" ? "descending" : "none"}>
                      <button type="button" className="font-medium hover:underline" onClick={() => setSortHealth(sortHealth === "asc" ? "desc" : "asc")}>
                        Listing health{sortHealth === "asc" ? " ▲" : sortHealth === "desc" ? " ▼" : ""}
                      </button>
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">Category</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Sold (30 days)</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">In stock</th>
                    <th scope="col" className="px-3 py-2 font-medium">Search visibility</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {view.rows.map((p) => (
                    <ProductRowView
                      key={p.productId}
                      p={p}
                      on={p.productId === item}
                      choosing={choosing}
                      checked={chosen.includes(p.productId)}
                      onToggle={() => toggleChosen(p.productId)}
                      onOpen={() => (choosing ? toggleChosen(p.productId) : setItem(p.productId))}
                      visibility={ready ? byProduct.get(p.productId) : undefined}
                      price={money(p.priceMinor, p.currency)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">{view.from}–{view.to} of {formatNumber(rows.length)}</span>
            <span className="flex-1" />
            <Button size="sm" variant="outline" disabled={view.page <= 1} onClick={() => setShown(view.page - 1)}>‹ Previous</Button>
            <Button size="sm" variant="outline" disabled={view.page >= view.pages} onClick={() => setShown(view.page + 1)}>Next ›</Button>
          </div>
        </div>

        {selected ? (
          <ListingCard item={selected} visibility={ready ? byProduct.get(selected.productId) : undefined} price={money(selected.priceMinor, selected.currency)} onClose={() => setItem("")} />
        ) : (
          <div className="hidden rounded-lg border border-dashed p-4 text-sm text-muted-foreground lg:block">Pick a product to see what to fix on its listing.</div>
        )}
      </div>

      {pricing && (
        <StudioNoPlanProvider>
          <BatchStartFlow open initialIds={chosen} onClose={() => setPricing(false)} />
        </StudioNoPlanProvider>
      )}
    </div>
  );
}

function VisibilityNote({ ready }: { ready: VisibilityReady }) {
  const h = headline(ready);
  const caveat = caveatFor(ready);
  const when = windowSentence(ready.window);
  return (
    <div className="flex flex-col gap-0.5 text-micro text-muted-foreground">
      <p className="text-sm font-medium text-foreground">{h.text}</p>
      {caveat && <p>{caveat}</p>}
      {ready.stale && <p>This is the last read we completed; the daily sync has not run since.</p>}
      <p>Reading {ready.siteUrl}{when ? ` · ${when}` : ""}</p>
    </div>
  );
}

function ProductRowView({ p, on, choosing, checked, onToggle, onOpen, visibility, price }: { p: CatalogItem; on: boolean; choosing: boolean; checked: boolean; onToggle: () => void; onOpen: () => void; visibility: ProductRow | undefined; price: string }) {
  const pct = listingPct(p.health.qualityScore);
  const good = listingBand(p.health.qualityScore) === "healthy";
  const v = visibility ? stateLabel(String(visibility.state ?? "")) : null;
  return (
    <tr className={on ? "border-b bg-muted" : "border-b"}>
      {choosing && (
        <td className="px-3 py-2">
          <Checkbox checked={checked} onCheckedChange={onToggle} aria-label={STUDIO_COPY.batchStart.rowLabel(p.title || "Untitled product")} />
        </td>
      )}
      <td className="px-3 py-2">
        <button type="button" onClick={onOpen} className="flex items-center gap-3 text-left" aria-current={on ? "true" : undefined}>
          {p.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img width={36} height={36} loading="lazy" src={p.imageUrl} alt="" className="size-9 shrink-0 rounded-md object-cover" />
          ) : (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted"><PackageSearch aria-hidden className="size-4 text-muted-foreground" /></span>
          )}
          <span className="min-w-0">
            <b className="line-clamp-1 font-semibold">{p.title || "Untitled product"}</b>
            <span className="block text-micro text-muted-foreground">{p.health.issues.length === 0 ? "No issues found" : `${p.health.issues.length} ${p.health.issues.length === 1 ? "issue" : "issues"}`}</span>
          </span>
        </button>
      </td>
      <td className="px-3 py-2 text-right tabular-nums">
        {pct}% <StatusPill tone={good ? "ok" : "high"}>{good ? "Healthy" : "Needs work"}</StatusPill>
      </td>
      <td className="px-3 py-2 text-muted-foreground">{p.category ?? <span title="This product has no category in your store">—</span>}</td>
      <td className="px-3 py-2 text-right tabular-nums">{p.unitsSold ?? <span className="text-muted-foreground" title="Your orders are not connected yet, so sales are not counted">—</span>}</td>
      <td className="px-3 py-2 text-right tabular-nums">{p.stock ?? <span className="text-muted-foreground" title="Your store does not count stock for this product">—</span>}</td>
      <td className="px-3 py-2">{v ? <StatusPill tone={visibilityTone(v.tone)}>{v.label}</StatusPill> : <span className="text-muted-foreground" title="Search visibility is not available for this product">—</span>}</td>
      <td className="px-3 py-2 text-right tabular-nums">{price}</td>
    </tr>
  );
}

function ListingCard({ item, visibility, price, onClose }: { item: CatalogItem; visibility: ProductRow | undefined; price: string; onClose: () => void }) {
  const pct = listingPct(item.health.qualityScore);
  const v = visibility ? stateLabel(String(visibility.state ?? "")) : null;
  return (
    <aside aria-label={`${item.title || "Product"} listing`} className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex items-start gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{item.title || "Untitled product"}</h2>
        <Button className="ml-auto" size="sm" variant="ghost" aria-label="Close" onClick={onClose}>✕</Button>
      </div>
      <span className="text-micro text-muted-foreground">{price} · {item.channel}</span>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Listing health · {pct}%</span>
        <Progress value={pct} aria-label={`Listing health ${pct} percent`} />
      </div>
      {v && (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Search visibility · {v.label}</span>
          {v.blurb && <span className="text-micro text-muted-foreground">{v.blurb}</span>}
        </div>
      )}
      {item.health.issues.length === 0 ? (
        <p className="text-sm text-success-on-tint">This listing looks great.</p>
      ) : (
        <ul className="flex flex-col">
          {item.health.issues.map((issue) => (
            <li key={issue} className="flex gap-2 border-t py-2 text-sm first:border-t-0">
              <span aria-hidden className="font-semibold">!</span>
              <b className="font-semibold">{LISTING_ISSUE_LABEL[issue] ?? issue}</b>
            </li>
          ))}
        </ul>
      )}
      {item.sourceProductId ? <FixListing key={item.productId} productId={item.sourceProductId} /> : null}
      <div className="flex flex-wrap gap-1.5">
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/stock">Stock</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/pricing">Pricing</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/reviews">Reviews</Link></Button>
      </div>
    </aside>
  );
}
