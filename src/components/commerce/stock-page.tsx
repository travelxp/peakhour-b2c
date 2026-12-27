"use client";

import Link from "next/link";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { Toolbar } from "@/components/console/toolbar";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useInventory, useInventoryDiagnosis, type InventoryItem } from "@/hooks/use-inventory";
import { useProposeRestock, useReplenisher, useReplenisherBrief, type PlanVendor, type RestockCandidate } from "@/hooks/use-commerce-replenisher";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { STOCK_EXTRAS, coverWords, filterStock, matchesStockExtra, perDay, soldSummary, stockCounts, type StockExtra, type StockFilter } from "@/lib/commerce-console";
import { useSaveVendorTerms, useSetStockNotNow, useStockNotNow } from "@/hooks/use-commerce-console";
import { leadTimeWords, refusalSentence } from "@/lib/api/commerce-console";
import { Input } from "@/components/ui/input";
import { salesReadNote, stockNotCountedNote, stockPhrase, stockReadFailedNote } from "@/lib/stock-count";

import { formatInBusinessZone } from "@/lib/zoned-format";
type Diagnose = ReturnType<typeof useInventoryDiagnosis>;
type Brief = ReturnType<typeof useReplenisherBrief>;
const StockActionsContext = createContext<{ diagnose: Diagnose; brief: Brief } | null>(null);

/** Holds the two paid reads so the buttons in the page header and the answers in the page body share one state. */
export function StockProvider({ children }: { children: ReactNode }) {
  const diagnose = useInventoryDiagnosis();
  const brief = useReplenisherBrief();
  const value = useMemo(() => ({ diagnose, brief }), [diagnose, brief]);
  return <StockActionsContext.Provider value={value}>{children}</StockActionsContext.Provider>;
}

function useStockActions() {
  const ctx = useContext(StockActionsContext);
  if (!ctx) throw new Error("StockProvider is missing");
  return ctx;
}

/** The two paid buttons, each with its price off the rate card before it is pressed (rule E3). */
export function StockHeaderActions() {
  const { diagnose, brief } = useStockActions();
  const checkPrice = useCommercePrice("inventoryDiagnosis");
  const briefPrice = useCommercePrice("replenisherBrief");
  return (
    <>
      <PriceButton variant="outline" price={checkPrice} disabled={diagnose.isPending} onClick={() => diagnose.mutate()}>
        {diagnose.isPending ? "Explaining…" : "Explain my stock"}
      </PriceButton>
      <PriceButton price={briefPrice} disabled={brief.isPending} onClick={() => brief.mutate()}>
        {brief.isPending ? "Writing…" : "Get restock brief"}
      </PriceButton>
    </>
  );
}

export function StockPage() {
  return (
    <CommerceGate name="Stock">
      <StockBody />
    </CommerceGate>
  );
}

const byCover = (a: InventoryItem, b: InventoryItem) => (a.daysOfCover ?? Number.POSITIVE_INFINITY) - (b.daysOfCover ?? Number.POSITIVE_INFINITY);

function StockBody() {
  const inv = useInventory();
  const plan = useReplenisher();
  const { diagnose, brief } = useStockActions();
  const [filter, setFilter] = useState<StockFilter>("at_risk");
  const [q, setQ] = useState("");
  const [extra, setExtra] = useState<StockExtra>("any");
  const notNow = useStockNotNow();
  const setAside = useMemo(() => new Map((notNow.data?.items ?? []).map((n) => [n.sourceProductId, n.until])), [notNow.data]);
  const { formatNumber } = useLocale();

  const items = inv.data?.items;
  const apiCounts = inv.data?.counts;
  const inStock = inv.data?.inStock;
  const scanned = inv.data?.scanned ?? 0;
  // The chips come from the api's own totals, not from the rows that came back: it returns the most urgent rows first and may cut the rest. Sold out is read off the rows.
  const counts = useMemo(() => {
    const c = stockCounts(items ?? []);
    if (!apiCounts) return c;
    const soldOut = inStock !== undefined && (items?.length ?? 0) < scanned ? Math.max(0, scanned - inStock) : c.sold_out;
    return { ...c, all: scanned, at_risk: apiCounts.at_risk, too_much: apiCounts.slow, sold_out: soldOut };
  }, [items, scanned, apiCounts, inStock]);
  const list = useMemo(() => [...filterStock(items ?? [], filter, q)].filter((i) => matchesStockExtra(i, extra)).sort(byCover), [items, filter, q, extra]);

  if (inv.isPending) return <LoadingState shape="split" label="Loading your stock" />;
  if (!inv.data) {
    if (isNoStore(inv.error)) return <ConnectStore what="Stock" />;
    return <ErrorState what="stock" reason="Your store didn't answer, so days of stock are missing. Nothing was changed." onRetry={() => void inv.refetch()} />;
  }
  const data = inv.data;
  const note = stockNotCountedNote(data.stockUnknown);
  const salesNote = salesReadNote(data, formatNumber);
  const readFailed = stockReadFailedNote(data, formatNumber);
  const capped = items !== undefined && items.length < data.scanned;
  const answers = [
    diagnose.data ? { id: "check", title: "Explain my stock", text: diagnose.data.diagnosis } : null,
    brief.data ? { id: "brief", title: "Restock brief", text: brief.data.brief } : null,
  ].filter((x): x is { id: string; title: string; text: string } => x !== null);

  return (
    <div className="flex flex-col gap-4">
      {plan.isError && !isNoStore(plan.error) && <ErrorState what="the restock plan" reason="The suggested orders below are missing. Nothing was changed." onRetry={() => void plan.refetch()} />}
      {(diagnose.isError || brief.isError) && (
        <ErrorState
          what={diagnose.isError ? "your stock explanation" : "the restock brief"}
          reason={`${(((diagnose.isError ? diagnose.error : brief.error) as { message?: string } | null)?.message ?? "It did not finish.")} You were not charged for an answer you did not get.`}
          onRetry={() => (diagnose.isError ? diagnose.mutate() : brief.mutate())}
        />
      )}
      {answers.map((a) => (
        <section key={a.id} className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">{a.title}</h2>
          <p className="whitespace-pre-wrap text-sm">{a.text}</p>
        </section>
      ))}

      {data.scanned === 0 ? (
        <EmptyState title="No products have synced yet" text="Once your catalogue and recent orders sync, what will run out appears here." />
      ) : (
        <>
          <TileGrid>
            <Tile label="At risk of selling out" value={formatNumber(counts.at_risk)} source={`of ${formatNumber(data.scanned)}${data.truncated ? "+" : ""} products · last ${data.windowDays} days' pace`} />
            <Tile label="Sold out" value={formatNumber(counts.sold_out)} />
            <Tile label="Too much stock" value={formatNumber(counts.too_much)} source="slow or tying up capital" />
          </TileGrid>
          {salesNote && (
            <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${salesNote.tone === "warn" ? "border-warning/30 bg-warning/10 text-warning-on-tint" : "bg-muted/40 text-muted-foreground"}`}>{salesNote.text}</p>
          )}
          {readFailed && (
            <div role="alert" className="flex flex-col gap-1 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-on-tint">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{readFailed.text}</p>
                {/* drawn: the banner carries "Try again" (Commerce > Stock partial read) */}
                <Button size="sm" variant="outline" disabled={inv.isFetching} onClick={() => void inv.refetch()}>{inv.isFetching ? "Reading…" : "Try again"}</Button>
              </div>
              {readFailed.names.length > 0 && (
                <p className="text-micro">
                  {readFailed.names.join(", ")}
                  {readFailed.more > 0 ? `, and ${formatNumber(readFailed.more)} more` : ""}
                </p>
              )}
            </div>
          )}
          {note && <p className="text-micro text-muted-foreground">{note}</p>}
          {capped && <p className="text-micro text-muted-foreground">Showing {formatNumber(items.length)} of {formatNumber(data.scanned)}{data.truncated ? "+" : ""} products, the most urgent first. Search and the filters cover these {formatNumber(items.length)}; the counts above are for the whole catalogue.</p>}
          <Toolbar
            chips={[
              { key: "at_risk", label: "At risk", count: counts.at_risk },
              { key: "sold_out", label: "Sold out", count: counts.sold_out },
              { key: "too_much", label: "Too much stock", count: counts.too_much },
              { key: "all", label: "All", count: counts.all },
            ]}
            value={filter}
            onChange={(k) => setFilter(k as StockFilter)}
            search={{ value: q, onChange: setQ, placeholder: "Search products…" }}
            moreFilters={
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-sm font-semibold">How it sells</legend>
                {STOCK_EXTRAS.map((e) => (
                  <label key={e.key} className="flex items-center gap-2 text-sm">
                    <input type="radio" name="stock-extra" checked={extra === e.key} onChange={() => setExtra(e.key)} />
                    {e.label}
                  </label>
                ))}
              </fieldset>
            }
          />
          {extra === "not_selling" && items ? <p data-stock-sold-summary className="text-sm text-muted-foreground">{soldSummary(items)}</p> : null}
          {list.length === 0 ? (
            <EmptyState title="No products in this view" text={filter === "at_risk" ? "Nothing is at risk of selling out at the last sales pace." : "Change the filter or the search to see more."} />
          ) : (
            <QueueSplit
              listLabel="Products by days of stock"
              items={list}
              itemKey={(i) => i.sourceProductId}
              renderItem={(i) => (
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2"><b className="line-clamp-1 font-semibold">{i.title || "Untitled product"}</b><span className="ml-auto text-micro text-muted-foreground">{coverWords(i.daysOfCover, i.stock)}</span></span>
                  <span className="block text-micro text-muted-foreground">{stockPhrase(i)} · selling {perDay(i.unitsSold, data.windowDays)} a day</span>
                </span>
              )}
              renderDetail={(i) => <StockDetail item={i} until={setAside.get(i.sourceProductId)} windowDays={data.windowDays} candidate={plan.data?.candidates.find((c) => c.sourceProductId === i.sourceProductId)} coveredOnOrder={plan.data?.coveredByOrders?.find((c) => c.sourceProductId === i.sourceProductId)?.onOrder} leadTimeDays={plan.data?.leadTimeDays} coverDays={plan.data?.targetCoverDays} />}
            />
          )}
        </>
      )}
      <RestockPlan setAside={setAside} />
      <VendorLeadTimes vendors={plan.data?.vendors ?? []} />
    </div>
  );
}

function StockDetail({ item, until, windowDays, candidate, coveredOnOrder, leadTimeDays, coverDays }: { item: InventoryItem; until: string | undefined; windowDays: number; candidate: RestockCandidate | undefined; coveredOnOrder: number | undefined; leadTimeDays: number | undefined; coverDays: number | undefined }) {
  const propose = useProposeRestock();
  const aside = useSetStockNotNow();
  const { formatNumber } = useLocale();
  const formatInt = (n: number) => formatNumber(n);
  const [done, setDone] = useState(false);
  const money = useCommerceMoney();
  const cover = coverWords(item.daysOfCover, item.stock);
  const notCounted = item.stockKnown === false;
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{item.title || "Untitled product"}</h2>
        <span className="ml-auto">{item.health === "at_risk" ? <StatusPill tone="crit">At risk of selling out</StatusPill> : item.health === "slow" ? <StatusPill tone="high">Too much stock</StatusPill> : item.health === "watchlist" ? <StatusPill tone="info">Watch</StatusPill> : <StatusPill tone="ok">Healthy</StatusPill>}</span>
      </div>
      <TileGrid>
        <Tile label="In stock" value={notCounted ? undefined : item.stock === null ? undefined : formatInt(item.stock)} na={notCounted ? "Stock not counted" : item.stock === null ? "Stock untracked" : undefined} source={candidate?.locationName ?? undefined} />
        <Tile label="Selling per day" value={perDay(item.unitsSold, windowDays)} source={`last ${windowDays} days`} />
        <Tile label="Days of stock" value={cover || undefined} na={cover ? undefined : "Not known: no sales pace or stock count"} source={candidate?.leadTimeDays ? `${candidate.vendor ? `${candidate.vendor}: ` : ""}${leadTimeWords(candidate.leadTimeDays, candidate.termsAreDefault !== false)} to resupply` : leadTimeDays ? `restock plan assumes ${leadTimeDays} days to resupply` : undefined} />
      </TileGrid>
      {candidate ? (
        <div className="flex flex-col gap-0.5 border-t pt-2.5 text-sm">
          <b className="font-semibold">Suggested order: {formatInt(candidate.recommendedRestockQty)}</b>
          {(candidate.onOrder ?? 0) > 0 && (
            <span className="text-micro text-muted-foreground">Already on order: {formatInt(candidate.onOrder ?? 0)}{(candidate.onOrderNumbers?.length ?? 0) > 0 ? ` (${candidate.onOrderNumbers?.join(", ")})` : ""}, taken off this suggestion until the stock arrives or you mark the order as arrived.</span>
          )}
          <span className="text-micro text-muted-foreground">
            Aims for {candidate.coverDays ?? coverDays ?? "?"} days of cover at the last {windowDays} days&apos; pace{candidate.seasonFactor != null && candidate.seasonFactor !== 1 ? ", adjusted for season" : ""}.
            {candidate.seasonReason ? ` ${candidate.seasonReason}` : ""}
            {candidate.lostSalesAvoidedMinor !== null ? ` A stock-out would cost about ${money(candidate.lostSalesAvoidedMinor, candidate.currency)} in sales.` : ""}
          </span>
        </div>
      ) : (
        <p className="border-t pt-2.5 text-micro text-muted-foreground">{(coveredOnOrder ?? 0) > 0 ? `Covered by ${formatInt(coveredOnOrder ?? 0)} already on order. No new order is needed until it arrives.` : notCounted ? "No restock is suggested for a product whose stock is not counted." : "No restock is suggested for this product right now."}</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {candidate && (
          <PriceButton
            // A restock proposal is a free read: the replenisher logs an intent and the route has no meter.
            price={0}
            disabled={done || propose.isPending}
            onClick={() =>
              propose.mutate(candidate.sourceProductId, {
                onSuccess: () => {
                  setDone(true);
                  toast.success("Restock proposed", { description: "It is waiting for your approval on Commerce home." });
                },
                onError: () => toast.error("Couldn't propose the restock", { description: "Nothing was changed. Try again." }),
              })
            }
          >
            {done ? "Proposed" : "Propose restock"}
          </PriceButton>
        )}
        {candidate && (until ? (
          <Button variant="ghost" disabled={aside.isPending} onClick={() => aside.mutate({ sourceProductId: item.sourceProductId, undo: true }, { onError: () => toast.error("Couldn't bring it back", { description: "Nothing was changed. Try again." }) })}>Show again</Button>
        ) : (
          <Button variant="ghost" disabled={aside.isPending} onClick={() => aside.mutate({ sourceProductId: item.sourceProductId }, { onSuccess: () => toast.success("Set aside for 30 days", { description: "It comes back in the restock plan then, or when you press Show again." }), onError: (e) => toast.error("Couldn't set it aside", { description: refusalSentence(e, "Nothing was changed. Try again.") }) })}>Not now</Button>
        ))}
        <Button asChild variant="ghost"><Link href="/dashboard/commerce/products">Open product</Link></Button>
      </div>
      {candidate && until && <span className="text-micro text-muted-foreground">Set aside until {formatInBusinessZone(until, undefined, { day: "numeric", month: "short" })}. It stays out of the restock plan until then.</span>}
      {candidate && <span className="text-micro text-muted-foreground">A proposal goes to Needs you for approval. Peakhour never orders from your supplier.</span>}
    </section>
  );
}

function RestockPlan({ setAside }: { setAside: Map<string, string> }) {
  const { formatNumber } = useLocale();
  const formatInt = (n: number) => formatNumber(n);
  const plan = useReplenisher();
  const propose = useProposeRestock();
  const [proposed, setProposed] = useState<Set<string>>(new Set());
  const [showAside, setShowAside] = useState(false);
  if (plan.isPending) return <LoadingState shape="table" label="Loading the restock plan" />;
  if (!plan.data) return null; // the error row above already says it
  const all = plan.data.candidates;
  const asideCount = all.filter((c) => setAside.has(c.sourceProductId)).length;
  const rows = showAside ? all : all.filter((c) => !setAside.has(c.sourceProductId));
  return (
    <section className="flex flex-col gap-2">
    <div className="flex flex-wrap items-baseline gap-2"><h2 className="font-display text-[0.9375rem] font-semibold">Restock plan</h2><span className="ml-auto text-sm text-muted-foreground">{rows.length} {rows.length === 1 ? "product" : "products"} at risk</span></div>
    {rows.some((c) => c.proposed === null) && (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">Couldn&apos;t check which restocks are already in Needs you. <Button size="sm" variant="outline" onClick={() => void plan.refetch()}>Retry</Button></p>
    )}
    {asideCount > 0 && <Button size="sm" variant="ghost" className="self-start" aria-pressed={showAside} onClick={() => setShowAside((v) => !v)}>{showAside ? "Hide" : "Show"} {asideCount} set aside with Not now</Button>}
    <BreakdownTable
      caption="Restock plan"
      rowKey={(c: RestockCandidate) => c.sourceProductId}
      rows={rows}
      empty={<EmptyState title={plan.data.scanned ? "Nothing to restock" : "No products have synced yet"} text={plan.data.scanned ? "Nothing needs restocking right now: no at-risk product has recent demand outrunning its stock." : "No products have synced yet. Your restock plan appears once your catalogue and recent orders sync."} />}
      columns={[
        { key: "title", header: "Product", render: (c: RestockCandidate) => (c.title || "Untitled product") + (c.locationName ? ` · ${c.locationName}` : "") },
        { key: "stock", header: "In stock", numeric: true, render: (c: RestockCandidate) => formatInt(c.locationStock ?? c.currentStock), sortValue: (c: RestockCandidate) => c.locationStock ?? c.currentStock },
        { key: "velocity", header: "Selling per day", numeric: true, render: (c: RestockCandidate) => c.dailyVelocity, sortValue: (c: RestockCandidate) => c.dailyVelocity },
        { key: "cover", header: "Days of stock", numeric: true, render: (c: RestockCandidate) => (c.daysOfCover === null ? "Out of stock" : c.daysOfCover), sortValue: (c: RestockCandidate) => c.daysOfCover ?? -1 },
        { key: "onOrder", header: "On order", numeric: true, render: (c: RestockCandidate) => ((c.onOrder ?? 0) > 0 ? formatInt(c.onOrder ?? 0) : "None"), sortValue: (c: RestockCandidate) => c.onOrder ?? 0 },
        { key: "qty", header: "Suggested order", numeric: true, render: (c: RestockCandidate) => formatInt(c.recommendedRestockQty) + (c.seasonFactor != null && c.seasonFactor !== 1 ? " *" : ""), sortValue: (c: RestockCandidate) => c.recommendedRestockQty },
        {
          key: "action",
          header: "",
          render: (c: RestockCandidate) =>
            proposed.has(c.sourceProductId) || c.proposed === true ? (
              <StatusPill tone="gold">In Needs you</StatusPill>
            ) : c.proposed === null ? null /* the api could not check: neither the pill nor Propose, which could make a second row */ : (
              <Button
                size="sm"
                variant="outline"
                disabled={propose.isPending && propose.variables === c.sourceProductId}
                onClick={() =>
                  propose.mutate(c.sourceProductId, {
                    onSuccess: () => setProposed((prev) => new Set(prev).add(c.sourceProductId)),
                    onError: () => toast.error("Couldn't propose the restock", { description: "Nothing was changed. Try again." }),
                  })
                }
              >
                Propose
              </Button>
            ),
        },
      ]}
    />
    {rows.some((c) => c.seasonFactor != null && c.seasonFactor !== 1) && (
      <p className="text-micro text-muted-foreground">* Adjusted for season: the selling pace is raised or lowered by how the same weeks sold last year. Open the product in the list above for the reason.</p>
    )}
    {(plan.data.coveredByOrders?.length ?? 0) > 0 && (
      <p className="text-micro text-muted-foreground">{plan.data.coveredByOrders?.length} more {plan.data.coveredByOrders?.length === 1 ? "product is" : "products are"} covered by units already on order and left out of this table.</p>
    )}
    </section>
  );
}

/** Each vendor's lead time and days of stock to hold. Saving changes the plan above; "Use the defaults" removes the vendor's own terms. */
function VendorLeadTimes({ vendors }: { vendors: PlanVendor[] }) {
  if (vendors.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-[0.9375rem] font-semibold">Supplier lead times</h2>
      <p className="text-micro text-muted-foreground">How long each supplier takes to deliver, and how many days of stock to hold. The restock plan uses these; a supplier you have not set uses the default.</p>
      <ul className="flex flex-col divide-y rounded-lg border bg-card">
        {vendors.map((v) => (
          <VendorRow key={`${v.vendor}:${v.leadTimeDays}:${v.coverDays}:${v.isDefault}`} v={v} />
        ))}
      </ul>
    </section>
  );
}

function VendorRow({ v }: { v: PlanVendor }) {
  const save = useSaveVendorTerms();
  const [lead, setLead] = useState(String(v.leadTimeDays));
  const [cover, setCover] = useState(String(v.coverDays));
  const l = Number(lead);
  const c = Number(cover);
  const valid = Number.isInteger(l) && l >= 1 && Number.isInteger(c) && c >= 1 && c >= l;
  const dirty = l !== v.leadTimeDays || c !== v.coverDays;
  return (
    <li className="flex flex-wrap items-end gap-3 px-3 py-2.5 text-sm">
      <span className="min-w-0 flex-1">
        <b className="font-semibold">{v.vendor}</b>
        <span className="block text-micro text-muted-foreground">
          {leadTimeWords(v.leadTimeDays, v.isDefault)}
          {typeof v.lastDaysToArrive === "number" ? ` · last order took ${v.lastDaysToArrive} days` : ""}
        </span>
      </span>
      <label className="flex flex-col gap-0.5 text-micro text-muted-foreground">
        Days to deliver
        <Input className="h-8 w-24" inputMode="numeric" value={lead} onChange={(e) => setLead(e.target.value)} />
      </label>
      <label className="flex flex-col gap-0.5 text-micro text-muted-foreground">
        Days of stock to hold
        <Input className="h-8 w-24" inputMode="numeric" value={cover} onChange={(e) => setCover(e.target.value)} />
      </label>
      <Button
        size="sm"
        variant="outline"
        disabled={!valid || !dirty || save.isPending}
        onClick={() => save.mutate({ vendor: v.vendor, terms: { leadTimeDays: l, coverDays: c } }, { onSuccess: () => toast.success("Lead time saved"), onError: (e) => toast.error("Couldn't save", { description: refusalSentence(e, "Nothing was changed.") }) })}
      >
        Save
      </Button>
      {!v.isDefault && (
        <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ vendor: v.vendor, terms: null }, { onSuccess: () => toast.success("Back to the defaults") })}>
          Use the defaults
        </Button>
      )}
      {!valid && <span className="basis-full text-micro text-destructive">Use whole days, and hold at least as many days of stock as the supplier takes to deliver.</span>}
    </li>
  );
}
