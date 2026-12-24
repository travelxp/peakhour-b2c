"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { StudioNoPlanProvider } from "@/components/studio/studio-quote";
import { useUrlParam } from "@/components/commerce/use-url-param";
import { FixListing, type FixIntent } from "@/components/commerce/fix-listing";
import { useResync, useSyncStatus } from "@/hooks/use-commerce-console";
import { refusalSentence } from "@/lib/api/commerce-console";
import { adminUrl } from "@/lib/demand-insights";
import { useCommerceCatalog, useCommerceProduct, LISTING_ISSUE_LABEL, type CatalogItem } from "@/hooks/use-commerce-catalog";
import { useSearchVisibility } from "@/hooks/use-search-visibility";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useSetProductCost } from "@/hooks/use-product-cost";
import { PriceButton } from "@/components/console/price-button";
import { useActiveStore } from "@/providers/active-store-provider";
import { useAuth } from "@/providers/auth-provider";
import { costCell, costDecimals, costOwnerName, costReadOf, missingCostItems, type CostCell, type CostRead } from "@/lib/product-cost";
import { COST_BAD, parseCostInput, writeFailureSentence } from "@/lib/commerce-settings-words";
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
  wasPriceLabel,
  type ProductFilter,
} from "@/lib/commerce-console";

// Studio's batch start (Pro tools) is its own chunk, kept out of this page's bundle; only the button shows for a person with Pro tools.
const BatchStartFlow = dynamic(() => import("@/components/studio/batch-start").then((m) => m.BatchStartFlow), { ssr: false });
const MakeForSeveralButton = dynamic(() => import("@/components/studio/batch-start").then((m) => m.MakeForSeveralButton), { ssr: false });

const API_PAGE = 100;
const ROWS = 25;

/** The page's chips: the three listing ones, plus the products with no cost per item. */
type ViewFilter = ProductFilter | "cost_missing";
/** What the two search columns mean, in the column heading: one is our own check, the other is Google's data. */
export const LISTING_HEALTH_HELP = "Our own checks on the listing, not from Google";
export const SEARCH_VISIBILITY_HELP = "From your Google Search Console";
const COST_OWNER_ONLY = "Only an owner or admin can change a cost per item, because a lower cost loosens the margin checks.";

/** A cost in the store's currency, to the currency's own decimals. A cost with no currency on file is a bare number, never a guessed symbol. */
function useCostFormat() {
  const { formatNumber } = useLocale();
  return useCallback(
    (amount: number, currency: string | null) => {
      if (!currency) return formatNumber(amount);
      const d = costDecimals(currency);
      return formatNumber(amount, { style: "currency", currency, minimumFractionDigits: d, maximumFractionDigits: d });
    },
    [formatNumber],
  );
}

/** The catalogue read for one API page (a hundred products). The header's CSV button and the table share it through the query cache. */
function useCatalogPage() {
  const [page] = useUrlParam("page", "1");
  const n = Math.max(1, Number.parseInt(page, 10) || 1);
  return { n, query: useCommerceCatalog(n, API_PAGE) };
}

/** Header actions: Re-sync (asks the store for its products again; admin only on the api) and the CSV of the products loaded. */
/** The store named on the sync button. A store list that could not be read names no platform, so the button says "your store". */
const STORE_NAME: Record<string, string> = { shopify: "Shopify", woocommerce: "WooCommerce" };

export function ProductsHeaderActions() {
  const { query } = useCatalogPage();
  const money = useCommerceMoney();
  const resync = useResync();
  const { store } = useActiveStore();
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
      {/* A re-sync only reads the store: it is free (the design's "Sync from Shopify · free"). */}
      <PriceButton variant="outline" price={0} disabled={resync.isPending} onClick={() => resync.mutate()}>
        {resync.isPending ? "Starting…" : `Sync from ${STORE_NAME[store?.platform ?? ""] ?? "your store"}`}
      </PriceButton>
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
  const filter: ViewFilter = filterRaw === "needs_work" || filterRaw === "healthy" || filterRaw === "cost_missing" ? filterRaw : "all";
  // The store-wide cost count rides on page 1 only (and is absent when the cost read failed), so every page asks page 1 whether the read worked.
  const first = useCommerceCatalog(1, API_PAGE);
  const costRead = costReadOf(first);
  const costWorked = costRead === "worked";
  const costFormat = useCostFormat();
  const [, setApiPage] = useUrlParam("page", "1");
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const [item, setItem] = useUrlParam("item", "");
  // `?fix=details|seo` with `?item=`: an Ask answer's "Fix description with AI" button lands on that product's fix, price shown.
  const [fixRaw] = useUrlParam("fix", "");
  const fix: FixIntent | null = fixRaw === "details" || fixRaw === "seo" ? fixRaw : null;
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
  // A link to a product that is not on the page loaded (an Ask answer's button): read that one product by id, in the same scope, and open it.
  const inPage = items.some((i) => i.productId === item);
  const single = useCommerceProduct(item, !!item && !!query.data && !inPage);
  // `?fix=` is used once: the fix panel asks for its price and the intent leaves the address, so reopening the product does not fire it again.
  const clearFix = useCallback(() => {
    const p = new URLSearchParams(params?.toString() ?? "");
    p.delete("fix");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }, [params, router, pathname]);
  const counts = useMemo(() => productCounts(items), [items]);
  const missing = useMemo(() => missingCostItems(items, costRead), [items, costRead]);
  const rows = useMemo(() => {
    const filtered = filter === "cost_missing" ? filterProducts(missing, "all", q) : filterProducts(items, filter, q);
    if (!sortHealth) return filtered;
    return [...filtered].sort((a, b) => (sortHealth === "asc" ? 1 : -1) * (a.health.qualityScore - b.health.qualityScore));
  }, [items, missing, filter, q, sortHealth]);
  const view = pageOf(rows, shown, ROWS);

  const ready = isUsableVisibility(visibility.data) ? visibility.data : null;
  const byProduct = useMemo(() => new Map<string, ProductRow>((ready?.products ?? []).map((p) => [p.productId, p])), [ready]);

  if (query.isPending) return <LoadingState shape="table" label="Loading your products" />;
  if (!query.data) {
    if (isNoStore(query.error)) return <ConnectStore what="Products" />;
    return <ErrorState what="your products" reason="Nothing was changed." onRetry={() => void query.refetch()} />;
  }
  const data = query.data;
  const selected = items.find((i) => i.productId === item) ?? single.data?.items.find((i) => i.productId === item) ?? null;
  const capped = data.total > items.length || apiPage > 1;

  return (
    <div className="flex flex-col gap-3">
      <Toolbar
        chips={[
          { key: "all", label: "All", count: counts.all },
          { key: "needs_work", label: "Needs work", count: counts.needs_work },
          { key: "healthy", label: "Healthy", count: counts.healthy },
          { key: "cost_missing", label: "Cost missing", count: costWorked ? missing.length : costRead === "loading" ? "…" : "?" },
        ]}
        value={filter}
        onChange={(k) => {
          setShown(1);
          setFilter(k);
        }}
        search={{ value: q, onChange: (v) => { setQ(v); setShown(1); }, placeholder: "Search products…" }}
        moreFilters={<p className="text-sm text-muted-foreground">Sort the table by listing health with the column heading.</p>}
      />

      {ready ? <VisibilityNote ready={ready} /> : visibility.isError ? <p className="text-micro text-muted-foreground">We couldn&apos;t load your search data just now, so Search visibility shows a dash.</p> : visibility.data ? <ConnectSearchConsoleNote state={visibility.data.state} /> : null}

      <CostNotice
        read={costRead}
        storeCount={first.data?.missingCostCount}
        loadedCount={missing.length}
        editableMissing={missing.filter((i) => i.costEditable === true).length}
        capped={capped}
        owner={costOwnerName(data.channel)}
        anyEditable={items.some((i) => i.costEditable === true)}
        canShow={filter !== "cost_missing"}
        onShow={() => {
          setShown(1);
          setFilter("cost_missing");
        }}
        onRetry={() => void first.refetch()}
        retrying={first.isFetching}
      />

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
            <div className="p-4">
              {filter === "cost_missing" && costRead === "loading" ? (
                <LoadingState shape="list" label="Reading cost per item" />
              ) : filter === "cost_missing" && !costWorked ? (
                <ErrorState what="cost per item" reason="So we can't tell which products are missing one. Nothing was changed." onRetry={() => void first.refetch()} />
              ) : filter === "cost_missing" && !q.trim() ? (
                <EmptyState title="Every product loaded has a cost" text={capped ? "That covers the products loaded on this page. Use the buttons above to look at the others." : "Margins, price tests and offers can use all of them."} />
              ) : (
                <EmptyState title="No products in this view" text="Change the filter or the search to see more." />
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Products with listing health, search visibility, price and cost per item</caption>
                <thead>
                  <tr className="border-b text-left text-micro text-muted-foreground">
                    {choosing && <th className="w-8 px-3 py-2"><span className="sr-only">{STUDIO_COPY.batchStart.catalogSelect}</span></th>}
                    <th scope="col" className="px-3 py-2 font-medium">Product</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium" aria-sort={sortHealth === "asc" ? "ascending" : sortHealth === "desc" ? "descending" : "none"}>
                      <button type="button" className="font-medium hover:underline" onClick={() => setSortHealth(sortHealth === "asc" ? "desc" : "asc")}>
                        Listing health{sortHealth === "asc" ? " ▲" : sortHealth === "desc" ? " ▼" : ""}
                      </button>
                      <span className="block text-micro font-normal">{LISTING_HEALTH_HELP}</span>
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">Category</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Sold (30 days)</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">In stock</th>
                    <th scope="col" className="px-3 py-2 font-medium">Search visibility<span className="block text-micro font-normal">{SEARCH_VISIBILITY_HELP}</span></th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Price</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Cost per item</th>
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
                      was={wasPriceLabel(p, money)}
                      cost={costCell(p, costRead)}
                      costFormat={costFormat}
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
          <ListingCard item={selected} visibility={ready ? byProduct.get(selected.productId) : undefined} price={money(selected.priceMinor, selected.currency)} costRead={costRead} fix={fix} onFixUsed={clearFix} onClose={() => setItem("")} shopDomain={query.data?.shopDomain} />
        ) : item && !inPage && (single.isError || (single.isSuccess && !single.data?.items.some((i) => i.productId === item))) ? (
          <div role="alert" data-slot="product-not-opened" className="flex flex-col items-start gap-2 rounded-lg border p-4 text-sm">
            <span>We couldn&apos;t open that product.</span>
            <Button size="sm" variant="outline" onClick={() => void single.refetch()}>Retry</Button>
          </div>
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

/** The search data is not ready: say why, and when Search Console is not connected, offer the way to connect it. */
function ConnectSearchConsoleNote({ state }: { state: string }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
      <span>{visibilityNotReady(state)}</span>
      {(state === "not_connected" || state === "not_configured") && <Button asChild size="sm" variant="outline"><Link href="/dashboard/integrations">{state === "not_connected" ? "Connect Search Console" : "Pick the site"}</Link></Button>}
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

function ProductRowView({ p, on, choosing, checked, onToggle, onOpen, visibility, price, was, cost, costFormat }: { p: CatalogItem; on: boolean; choosing: boolean; checked: boolean; onToggle: () => void; onOpen: () => void; visibility: ProductRow | undefined; price: string; was: string | null; cost: CostCell; costFormat: (amount: number, currency: string | null) => string }) {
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
      <td className="px-3 py-2 text-right tabular-nums">{price}{was ? <span className="ml-1.5 text-micro text-muted-foreground" data-slot="was-price">was {was}</span> : null}</td>
      <td className="px-3 py-2 text-right tabular-nums">
        {cost.kind === "known" ? costFormat(cost.amount, p.currency) : cost.kind === "missing" ? <StatusPill tone="high">Missing</StatusPill> : cost.kind === "loading" ? <span className="text-muted-foreground" title="Reading cost per item">…</span> : <span className="text-muted-foreground" title={cost.kind === "not_on_sale" ? "Not on sale, so no cost is needed" : "We couldn't read the cost per item just now"}>{"\u2014"}</span>}
      </td>
    </tr>
  );
}

/** Listing issues only the store can change: Peakhour writes no product title, photo or price. */
const STORE_ONLY_ISSUES: ReadonlySet<string> = new Set(["short_title", "missing_images", "no_price"]);

function ListingCard({ item, visibility, price, costRead, fix, onFixUsed, onClose, shopDomain }: { item: CatalogItem; visibility: ProductRow | undefined; price: string; costRead: CostRead; fix?: FixIntent | null; onFixUsed?: () => void; onClose: () => void; shopDomain?: string | null }) {
  const pct = listingPct(item.health.qualityScore);
  // The product's own page in the store's admin (owner retest 2026-12-24: "I'm not able to click the product or edit it"). Shopify only: the id is the store's numeric product id.
  const editHref = item.channel === "shopify" && item.sourceProductId ? adminUrl(shopDomain, `/products/${item.sourceProductId}`) : null;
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
      <CostSection item={item} read={costRead} />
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
              {/* ★No issue is a dead end (owner 2026-12-24): a title, photo or price is the store's own field, which Peakhour does not write, so the row goes to where it is changed. */}
              {STORE_ONLY_ISSUES.has(issue) && (editHref ? (
                <a className="ml-auto shrink-0 underline underline-offset-4" href={editHref} target="_blank" rel="noreferrer" data-slot="issue-fix-in-store" aria-label={`Fix ${(LISTING_ISSUE_LABEL[issue] ?? issue).toLowerCase()} in Shopify, opens in a new tab`}>Fix in Shopify</a>
              ) : (
                <span className="ml-auto shrink-0 text-muted-foreground" data-slot="issue-change-in-store">Change this in your store</span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {item.sourceProductId ? <FixListing key={item.productId} productId={item.sourceProductId} intent={fix ?? null} thinDescription={item.health.issues.includes("thin_description")} {...(onFixUsed ? { onIntentUsed: onFixUsed } : {})} /> : null}
      <div className="flex flex-wrap gap-1.5">
        {editHref && <Button asChild size="sm" variant="outline"><a href={editHref} target="_blank" rel="noreferrer" data-slot="edit-product-in-store">Edit product in Shopify</a></Button>}
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/stock">Stock</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/pricing">Pricing</Link></Button>
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/reviews">Reviews</Link></Button>
      </div>
    </aside>
  );
}

/** The note over the table: how many products have no cost per item, or that the count could not be read. Never claims "missing" without the count. */
export function CostNotice({ read, storeCount, loadedCount, editableMissing, capped, owner, anyEditable, canShow, onShow, onRetry, retrying }: { read: CostRead; storeCount: number | undefined; loadedCount: number; editableMissing?: number; capped: boolean; owner: string; anyEditable: boolean; canShow: boolean; onShow: () => void; onRetry: () => void; retrying: boolean }) {
  const { formatNumber } = useLocale();
  const { canDecide } = useCommerceAccess();
  if (read === "loading") return null;
  if (read === "failed") {
    return (
      <p role="status" className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
        We couldn&apos;t read cost per item just now, so this page says nothing about missing costs.
        <Button size="sm" variant="outline" disabled={retrying} onClick={onRetry}>{retrying ? "Trying…" : "Try again"}</Button>
      </p>
    );
  }
  if (!storeCount) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border bg-warning/12 px-3.5 py-2.5 text-sm">
      <span className="min-w-0 flex-1">
        <b className="font-semibold">Costs missing on {formatNumber(storeCount)} {storeCount === 1 ? "product" : "products"}.</b>{" "}
        Margins, price tests and offers leave a product out until its cost is known.{" "}
        {anyEditable ? "Add the cost per item in the product's panel." : `Add the cost per item in ${owner} and it arrives with the next sync.`}
        {capped && ` ${formatNumber(loadedCount)} of them are in the products loaded here.`}
      </span>
      {canShow && <Button size="sm" variant="outline" onClick={onShow}>{anyEditable && canDecide ? (capped || editableMissing === undefined ? "Add the costs" : `Add the ${formatNumber(editableMissing)} ${editableMissing === 1 ? "cost" : "costs"}`) : "Show them"}</Button>}
      {!anyEditable && <Button asChild size="sm" variant="ghost"><Link href="/dashboard/integrations">Connected accounts</Link></Button>}
    </div>
  );
}

/** Cost per item in the product's panel: read only where the store's platform owns the field, editable (owner or admin) where it does not. */
export function CostSection({ item, read }: { item: CatalogItem; read: CostRead }) {
  const { business } = useAuth();
  const store = useActiveStore();
  const format = useCostFormat();
  const cell = costCell(item, read);
  // An older api sends neither field: there is nothing true to show, so the section stays out.
  if (item.unitCost === undefined && item.costEditable === undefined) return null;
  const figure = cell.kind === "known" ? format(cell.amount, item.currency) : cell.kind === "missing" ? "Missing" : cell.kind === "loading" ? "Reading\u2026" : "Not available";
  if (item.costEditable !== true || cell.kind === "loading") {
    const owner = costOwnerName(item.channel);
    return (
      <div className="flex flex-col gap-0.5" data-slot="cost-readonly">
        <span className="text-sm font-medium">Cost per item · {figure}</span>
        <span className="text-micro text-muted-foreground">
          {cell.kind === "loading"
            ? "Reading the cost per item."
            : cell.kind === "unknown"
            ? "We couldn't read it just now."
            : `${cell.kind === "missing" ? "Not set" : "Set"} in ${owner}, so it is changed there and arrives with the next sync.`}
        </span>
      </div>
    );
  }
  // One editor per product and business: another product or a business switch starts from what is saved, never from a half-typed figure.
  return <CostEditor key={`${business?._id ?? "none"}:${store.merchantId ?? "one"}:${item.productId}`} item={item} cell={cell} figure={figure} />;
}

function CostEditor({ item, cell, figure }: { item: CatalogItem; cell: CostCell; figure: string }) {
  const save = useSetProductCost();
  const access = useCommerceAccess();
  const format = useCostFormat();
  const id = useId();
  const errId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const currency = item.currency;
  const savedText = cell.kind === "known" ? String(cell.amount) : "";
  const shown = draft ?? savedText;
  const unchanged = draft === null || draft.trim() === savedText;

  if (!access.canDecide) {
    return (
      <div className="flex flex-col gap-0.5" data-slot="cost-readonly">
        <span className="text-sm font-medium">Cost per item · {figure}</span>
        <span className="text-micro text-muted-foreground">{COST_OWNER_ONLY}</span>
      </div>
    );
  }
  if (!currency) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">Cost per item · {figure}</span>
        <span className="text-micro text-muted-foreground">This product has no currency yet, so a cost can&apos;t be recorded.</span>
      </div>
    );
  }

  const run = (cost: string | null) => {
    setProblem(null);
    setDone(null);
    save.mutate(
      { productId: item.productId, cost },
      {
        onSuccess: () => {
          setDraft(null);
          setDone(cost === null ? "Cleared. This product is left out of margins, price tests and offers until a cost is set." : `Saved. Margins, price tests and offers use ${format(Number(cost), currency)} from now on.`);
        },
        onError: (err) => setProblem(writeFailureSentence(err, { forbidden: COST_OWNER_ONLY, fallback: "Couldn't save that. Try again in a moment." })),
      },
    );
  };
  const onSave = () => {
    const parsed = parseCostInput(shown, costDecimals(currency));
    if (!parsed.ok) {
      setProblem(parsed.error || COST_BAD);
      setDone(null);
      return;
    }
    run(parsed.value);
  };

  return (
    <div className="flex flex-col gap-1.5" data-slot="cost-editor">
      <label htmlFor={id} className="text-sm font-medium">Cost per item · {figure}</label>
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          className="max-w-36"
          value={shown}
          placeholder="For example 12.50"
          aria-invalid={problem !== null ? true : undefined}
          aria-describedby={problem ? errId : undefined}
          disabled={save.isPending}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
            setDone(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !unchanged && !save.isPending) onSave();
          }}
        />
        <span className="text-micro text-muted-foreground">{currency}</span>
        <Button size="sm" disabled={unchanged || save.isPending} onClick={onSave}>{save.isPending ? "Saving…" : "Save · free"}</Button>
        {cell.kind === "known" && <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => { setDraft(null); run(null); }}>Clear</Button>}
      </div>
      <span className="text-micro text-muted-foreground">
        What one unit costs you, before tax. Applies to every size of this product (the highest is shown if sizes differ). Clear it if you are not sure: a missing cost is never read as zero.
        {cell.kind === "unknown" && " We couldn't read the saved cost just now."}
      </span>
      {problem && <p id={errId} role="alert" className="text-sm text-destructive-on-tint">{problem}</p>}
      {done && !problem && <p role="status" className="text-sm text-success-on-tint">{done}</p>}
    </div>
  );
}
