"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Banknote, Boxes, Percent, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { useWindow } from "@/components/console/window-picker";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { useOrdersZoneState } from "@/components/commerce/orders-window-picker";
import { pageRefusal } from "@/lib/api/commerce-cod-orders";
import { Progress } from "@/components/ui/progress";
import { Tile, TileGrid } from "@/components/console/tile";
import { WorkLog, type WorkLogRow } from "@/components/console/work-log";
import { ApproveRecButton, RejectRecButton, RoleNotice } from "@/components/commerce/approve-rec-button";
import { PendingExecutions } from "@/components/commerce/pending-executions";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { useAtRiskPrior, useCommerceSummary } from "@/hooks/use-commerce-summary";
import { useSalesWindow, useSyncStatus } from "@/hooks/use-commerce-console";
import { formatDayRange } from "@/lib/home-v2";
import { sharePct, tileDeltaOf, windowWords, type OwnerPart, type SalesWindow } from "@/lib/api/commerce-console";
import { useCommerceActivity } from "@/hooks/use-commerce-activity";
import { useCommerceCatalog } from "@/hooks/use-commerce-catalog";
import { useCodOnHoldByStore } from "@/hooks/use-commerce-cod-orders";
import { useNow } from "@/hooks/use-now";
import { useCommerceStores } from "@/hooks/use-commerce-stores";
import { useOffers } from "@/hooks/use-commerce-offers";
import { useCommerceRecommendations, useDecideRecommendation, type Recommendation } from "@/hooks/use-commerce-recommendations";
import { useReviewsList } from "@/hooks/use-commerce-reputation";
import { useWaOverview } from "@/hooks/use-wa-marketing";
import { agentLabel } from "@/lib/commerce-agents";
import { statusMeta } from "@/lib/commerce-action-status";
import { StatusPill } from "@/components/console/status-pill";
import { atRiskDelta, codOnHoldRow, listingBand, needsYouHeader, showSyncedPill, stockSplitLine } from "@/lib/commerce-console";
import { moneyMinor } from "@/lib/wa-marketing";
import { useActiveStore } from "@/providers/active-store-provider";
import { isMissingRoute, useOrdersSummary } from "@/hooks/use-commerce-orders";
import { clampOrdersWindow, coverageLines, incompleteRead } from "@/lib/api/commerce-orders";
import { formatInBusinessZone } from "@/lib/zoned-format";
import { useOrderAmounts } from "@/components/commerce/orders-page";
import type { OrderTotals } from "@/lib/api/commerce-orders";

/** How the store stays current, said on the Stores card: changes are pushed as they happen, and a full check runs once a day as the safety net. */
export const STORE_SYNC_NOTE = "Changes arrive as they happen, and we check everything once a day.";

/** Recommendation types the Pricer owns (the % icon); everything else is stock or listing work. */
const PRICE_TYPES = new Set(["dead_stock_recovery", "aov_increase", "margin_protect"]);

/**
 * Commerce home (T1): Needs you with Approve / Not now in the row, four tiles that each open their page, What Peakhour did, the Stores
 * card, and the note that the agent dials moved to Settings. Every figure is read from the api; the summary has no window of its own, so
 * each source line says which days it covers.
 */
export function CommerceHome() {
  return (
    <CommerceGate name="Commerce home" feature="commerce.command_center">
      <StoreRequired what="Commerce">
      <div className="flex flex-col gap-4">
        <NeedsYouCard />
        <PendingExecutions />
        <HomeTiles />
        <DidCard />
        <StoresCard />
        <div role="note" className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">The agent dials and the Emergency stop have moved to Settings › Autonomy, where each one asks before it changes.</span>
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/settings/autonomy">Open Autonomy</Link>
          </Button>
        </div>
      </div>
      </StoreRequired>
    </CommerceGate>
  );
}

function iconFor(rec: Recommendation) {
  return PRICE_TYPES.has(rec.type) ? <Percent className="size-3.5" aria-hidden /> : <Boxes className="size-3.5" aria-hidden />;
}

function NeedsYouCard() {
  const recs = useCommerceRecommendations();
  const reviews = useReviewsList("needs_response");
  const decide = useDecideRecommendation();
  // Offer ideas are decided on Offers (reach, codes, cost). One line here replaces them; if that read fails they stay listed so nothing is lost.
  const offers = useOffers();
  const offerIds = new Set((offers.data?.waiting ?? []).map((w) => w.id));
  const offerCount = offerIds.size;
  const items = (recs.data?.items ?? []).filter((r) => !offerIds.has(r.id));
  // ★the api's own total of reviews waiting for a reply (the list is capped); an older api sends none, so the page count is shown as "N+" when it may be capped
  const pageWaiting = reviews.data?.items.length ?? 0;
  const waiting = reviews.data?.total ?? pageWaiting;
  const reviewsCapped = reviews.data?.total === undefined && pageWaiting >= 20;

  // by kind from the api's counts of the WHOLE list, never the one page shown; each read keeps its own state (pending, failed, answered)
  // cash-on-delivery orders on hold in EVERY store with the tools: their own reads, so a failure never empties the rest (a failed read is said, never shown as none)
  const holds = useCodOnHoldByStore();
  // ★a final refusal is an answer, not a failed read: nothing to retry (as the Orders page's banner)
  const unread = holds.filter((s) => s.q.isError && !pageRefusal(s.q.error));
  const codQ = {
    isError: unread.length > 0,
    isLoading: holds.some((s) => s.q.isLoading),
    refetch: () => unread.forEach((s) => void s.q.refetch()),
  };
  const now = useNow();
  const found = holds.flatMap((s) => (s.q.data?.connected && s.q.data.rows.length > 0 ? [{ name: s.name, data: s.q.data }] : []));
  const codRow = codOnHoldRow(found.flatMap((s) => s.data.rows), found.some((s) => s.data.atLeast) || unread.some((s) => !s.q.data), now);
  const byStore = holds.length > 1 ? found.map((s) => `${s.name} ${s.data.rows.length}${s.data.atLeast ? "+" : ""}`).join(", ") : "";
  const totals = recs.data?.totalsByKind;
  const head = needsYouHeader(
    recs.isError ? { state: "error" } : recs.isPending ? { state: "pending" } : { state: "ok", total: recs.data?.total ?? 0, ...(totals ? { kinds: totals } : {}) },
    reviews.isError ? { state: "error" } : reviews.isLoading ? { state: "pending" } : { state: "ok", count: waiting, ...(reviewsCapped ? { atLeast: true } : {}) },
    offers.isError ? { state: "error" } : offers.isLoading ? { state: "pending" } : { state: "ok", count: offerCount },
    codQ.isError ? { state: "error" } : codQ.isLoading ? { state: "pending" } : { state: "ok", count: codRow?.count ?? 0, ...(codRow?.atLeast ? { atLeast: true } : {}) },
  );
  const summary = head.text;

  return (
    <section data-slot="needs-you-list" className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Needs you</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          {summary}
          {head.reviewsFailed && <> <Button size="xs" variant="outline" onClick={() => void reviews.refetch()}>Try again</Button></>}
          {head.offersFailed && <> <Button size="xs" variant="outline" onClick={() => void offers.refetch()}>Try again</Button></>}
          {head.codFailed && <> <Button size="xs" variant="outline" onClick={codQ.refetch}>Try again</Button></>}
          {" · "}<Link href={items.length === 0 && offerCount === 0 && waiting === 0 && codRow ? "/dashboard/commerce/orders?tab=cod" : items.length === 0 && waiting > 0 ? "/dashboard/commerce/reviews" : "/dashboard/commerce/pricing"} className="underline-offset-2 hover:underline">See all</Link>
        </span>
      </div>
      {recs.isPending ? (
        <LoadingState shape="list" label="Loading what is waiting for you" className="[&>div]:border-0 [&>div]:p-0" />
      ) : recs.isError ? (
        <ErrorState what="what is waiting for you" reason="This is a problem reading it, not an empty list." onRetry={() => void recs.refetch()} />
      ) : items.length === 0 && waiting === 0 && offerCount === 0 && !codRow && !codQ.isLoading && !codQ.isError && !reviews.isError ? (
        <p className="py-2 text-sm text-muted-foreground">Nothing is waiting on you. Peakhour adds price tests, restocks and review replies here when it finds them.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((rec) => {
            return (
              <li key={rec.id} className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
                <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted">{iconFor(rec)}</span>
                <span className="flex min-w-44 flex-1 flex-col gap-px">
                  <span className="font-semibold">{rec.title}</span>
                  {rec.reasonSummary ? <span className="text-micro text-muted-foreground">{rec.reasonSummary}</span> : null}
                </span>
                <ApproveRecButton rec={rec} decide={decide} />
                <RejectRecButton rec={rec} decide={decide} doneText="Not now. It won't be suggested again." />
                <RoleNotice />
              </li>
            );
          })}
          {offerCount > 0 && (
            <li className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
              <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted"><Percent className="size-3.5" /></span>
              <span className="flex min-w-44 flex-1 flex-col gap-px"><span className="font-semibold">{offerCount} offer {offerCount === 1 ? "idea is" : "ideas are"} waiting for a yes</span></span>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/offers">Open Offers</Link></Button>
            </li>
          )}
          {codQ.isLoading && !codRow && <li className="border-t py-2 text-sm text-muted-foreground first:border-t-0">Reading cash-on-delivery orders on hold…</li>}
          {codRow && (
            <li className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
              <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted"><Banknote className="size-3.5" /></span>
              <span className="flex min-w-44 flex-1 flex-col gap-px">
                <span className="font-semibold">{codRow.count}{codRow.atLeast ? "+" : ""} cash-on-delivery {codRow.count === 1 && !codRow.atLeast ? "order" : "orders"} on hold</span>
                <span className="text-micro text-muted-foreground">Not shipped until you decide or the shopper confirms{codRow.oldest ? ` · oldest ${codRow.oldest}` : ""}{byStore ? ` · ${byStore}` : ""}</span>
              </span>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/orders?tab=cod">Open Orders</Link></Button>
            </li>
          )}
          {waiting > 0 && (
            <li className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
              <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted"><Star className="size-3.5" /></span>
              <span className="flex min-w-44 flex-1 flex-col gap-px">
                <span className="font-semibold">{waiting} product {waiting === 1 ? "review needs" : "reviews need"} a reply</span>
              </span>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/reviews">Open Product reviews</Link></Button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

const orderDay = (iso: string) => formatInBusinessZone(iso, [], { day: "numeric", month: "short", year: "numeric" });

function HomeTiles() {
  // ★ the business zone, as on Home, Activity and Content: the window's days are the business's, not the browser's (FIGS review)
  // the Orders page's own zone read, so a tile and the page it opens count the same days
  const bz = useOrdersZoneState();
  const w = useWindow(bz.zone);
  const stores = useCommerceStores();
  const summary = useCommerceSummary();
  // the change line is its own read: it never holds the count back, and a failed or unanswered one is no line
  const prior = useAtRiskPrior(w);
  const wa = useWaOverview();
  const money = useCommerceMoney();
  const { formatNumber } = useLocale();
  const sales = useSalesWindow(w);
  // ★ORDER VALUE IS THE ORDERS PAGE'S OWN READ, so the two never differ. An api without it keeps the Sales tiles as they were.
  // ★NO ORDERS READ UNTIL THE BUSINESS ZONE IS KNOWN, as on the Orders page: "today" comes from it
  const ow = clampOrdersWindow(w, bz.zone);
  const orders = useOrdersSummary(ow, "all", !!bz.zone);
  const priorOrders = useOrdersSummary({ from: ow.prevFrom ?? ow.from, to: ow.prevTo ?? ow.to }, "all", !!bz.zone && !!ow.prevFrom);
  // ★ONCE SEEN, REMEMBERED: a refetch drops the error for a moment, and the Sales tiles must not flip back and forth
  const [missing, setMissing] = useState(false);
  const missingNow = !orders.data && orders.isError && isMissingRoute(orders.error);
  const amounts = useOrderAmounts();

  if (summary.isPending) return <LoadingState shape="tiles" label="Loading your store numbers" />;
  if (summary.isError || !summary.data) {
    return <ErrorState what="your store numbers" reason="Nothing was changed." onRetry={() => void summary.refetch()} />;
  }
  const d = summary.data;
  const cur = d.store.currency;
  const od = d.orderDerived;
  const notCounted = "Not counted yet: connect order access to see sales.";
  // Sales and Average order follow the page's window and compare it with the one before. Until that read arrives, or if it fails, the 30-day summary figures stand and say so.
  const win = sales.data && sales.data.ordersRead && sales.data.current ? sales.data : null;
  const salesTile = win
    ? {
        value: money(win.current!.gmvMinor, cur),
        delta: tileDeltaOf(win.current!.gmvMinor, win.prior?.gmvMinor, w.compareLabel),
        // FIGS: sales are PAID orders; the placed count (not cancelled, not a test order) sits beside it, so "11 orders · 3 paid" never reads as a contradiction
        source: `${win.current!.placedCount !== undefined ? `${formatNumber(win.current!.placedCount)} orders · ${formatNumber(win.current!.orderCount)} paid` : `${formatNumber(win.current!.orderCount)} paid orders`} · ${windowWords(w)}${w.window === "custom" ? "" : ` (${formatDayRange(w.from, w.to) ?? `${w.from} to ${w.to}`})`}`,
      }
    : { value: money(od.gmvMinor, cur), delta: undefined, source: `${formatNumber(od.orderCount)} orders · all store orders · last ${od.windowDays} days` };
  const aovTile = win
    ? { value: money(win.current!.aovMinor, cur), delta: tileDeltaOf(win.current!.aovMinor, win.prior?.aovMinor, w.compareLabel), source: `sales ÷ orders · ${windowWords(w)}` }
    : { value: money(od.aovMinor, cur), delta: undefined, source: `sales ÷ orders · last ${od.windowDays} days` };

  let recovered: { value?: string; na?: string; source?: string };
  if (wa.isPending) recovered = { na: "Loading recovered carts" };
  else if (wa.isError || !wa.data) recovered = { na: "Couldn't read recovered carts. Open Abandoned carts to try again." };
  else if (!wa.data.supported) recovered = { na: "Cart reminders work with Shopify stores." };
  else {
    const r = wa.data.recovery;
    recovered = {
      value: r.recoveredRevenue.length === 0 ? "None yet" : r.recoveredRevenue.map((x) => moneyMinor(x.minor, x.currency, formatNumber)).join(" + "),
      source: `${formatNumber(r.counts.recovered)} carts · after a reminder · last ${r.windowDays} days`,
    };
  }

  if (missingNow && !missing) setMissing(true);
  const olderApi = !orders.data && (missing || missingNow);
  const zoneProblem = bz.zone ? undefined : bz.status === "error" ? "Couldn't read your business time zone." : bz.status === "pending" ? "Loading your orders" : bz.unset ? "Pick your business time zone in Settings to see order figures." : "Pick a business";
  const read = orders.data?.available ? orders.data : null;
  const before = ow.prevFrom && priorOrders.data?.available && priorOrders.data.ordersRead ? priorOrders.data : null;
  // ★A CHANGE IS DRAWN ONLY BETWEEN TWO WHOLE READS: with a store missing or read in part, the two windows cover different stores
  const whole = !!read && !!before && !incompleteRead(read) && !incompleteRead(before);
  // ★"connect order access" only when nothing else explains it: a connected store not read for this period (before its first read, a stopped sync) is said as that
  const ordersNa = zoneProblem ?? (!read ? (orders.isError ? "Couldn't read your orders." : "Loading your orders") : read.ordersRead ? (read.totals.length ? undefined : incompleteRead(read) ? coverageLines(read, orderDay).join(" ") : "No orders yet") : read.notRead.length > 0 ? coverageLines(read, orderDay).join(" ") : notCounted);
  // one currency in both windows, with every amount known, or no change line: two currencies are never compared
  const single = (totals: readonly OrderTotals[] | undefined) => (totals?.length === 1 && totals[0]!.unknownOrders === 0 ? totals[0]! : null);
  const now = single(read?.totals);
  const was = single(before?.totals);
  const comparable = whole && now && was && now.currency !== null && now.currency === was.currency;
  const average = (t: OrderTotals) => (t.orders > t.unknownOrders ? Math.round(t.valueMinor / (t.orders - t.unknownOrders)) : null);
  // the Orders page opens on the same days the tile counted
  const ordersHref = `/dashboard/commerce/orders?${w.window === "custom" ? `window=custom&from=${w.from}&to=${w.to}` : `window=${w.window}`}`;
  const allStores = (stores.data?.length ?? 0) > 1 ? " · all stores" : "";
  const split = read?.totals.length
    ? `${formatNumber(read.counts.orders ?? 0)} ${read.counts.orders === 1 ? "order" : "orders"} · Prepaid ${amounts(read.totals, (t) => t.prepaid)} · COD ${amounts(read.totals, (t) => ({ amountMinor: t.codCollected.amountMinor + t.codToCollect.amountMinor, unknownOrders: t.codCollected.unknownOrders + t.codToCollect.unknownOrders }))}${read.totals.some((t) => t.prepaidPending.orders > 0) ? ` · Payment pending ${amounts(read.totals, (t) => t.prepaidPending)}` : ""}${read.totals.some((t) => t.statusUnknown.orders > 0) ? ` · Status not known ${amounts(read.totals, (t) => t.statusUnknown)}` : ""}${read.totals.some((t) => t.adjusted.orders > 0) ? ` · Part paid or refunded ${amounts(read.totals, (t) => t.adjusted)}` : ""}${incompleteRead(read) ? ` · ${coverageLines(read, orderDay).join(" ")}` : ""} · ${windowWords(ow)}${allStores}`
    : undefined;

  return (
    <>
    {bz.status === "error" && !olderApi && <ErrorState what="your business time zone" reason="Order figures need it to know which day is today. Nothing was changed." onRetry={bz.retry} />}
    <TileGrid>
      {olderApi ? (
        <>
          <Tile label="Sales" href="/dashboard/commerce/products" na={od.switchingOn ? notCounted : undefined} value={salesTile.value} delta={salesTile.delta} source={salesTile.source} />
          <Tile label="Average order" href="/dashboard/commerce/products" na={od.switchingOn ? notCounted : undefined} value={aovTile.value} delta={aovTile.delta} source={aovTile.source} />
        </>
      ) : (
        <>
          <Tile label="Order value" href={ordersHref} na={ordersNa} value={read?.totals.length ? amounts(read.totals, (t) => ({ amountMinor: t.valueMinor, unknownOrders: t.unknownOrders })) : undefined} delta={comparable ? tileDeltaOf(now.valueMinor, was.valueMinor, w.compareLabel) : undefined} source={split} />
          <Tile label="Average order" href={ordersHref} na={ordersNa} value={read?.totals.length ? read.totals.map((t) => (t.currency ? money(average(t), t.currency, { decimals: true }) : "not known (no currency)")).join(" + ") : undefined} delta={comparable ? tileDeltaOf(average(now), average(was), w.compareLabel) : undefined} source={`order value ÷ orders · ${windowWords(ow)}${allStores}`} />
        </>
      )}
      <Tile label="Products at risk of selling out" href="/dashboard/commerce/stock" value={formatNumber(d.inventory.atRisk)} delta={prior.isSuccess ? atRiskDelta(d.inventory.atRisk, prior.data) : undefined} deltaPending={prior.isPending} source={`of ${formatNumber(d.inventory.scanned)} products · from recent sales pace`} />
      <Tile label="Abandoned carts recovered" href="/dashboard/commerce/carts" value={recovered.value} na={recovered.na} source={recovered.source} />
    </TileGrid>
    </>
  );
}

function DidCard() {
  const activity = useCommerceActivity(8);
  const { formatRelativeTime } = useLocale();
  const rows = useMemo<WorkLogRow[]>(
    () =>
      (activity.data?.items ?? []).map((i) => ({
        id: i.id,
        title: i.title,
        meta: `${agentLabel(i.agent)} · ${statusMeta(i.status).label} · ${formatRelativeTime(i.at)}`,
      })),
    [activity.data, formatRelativeTime],
  );
  return (
    <WorkLog
      rows={rows}
      status={activity.isPending ? "loading" : activity.isError ? "error" : "ok"}
      onRetry={() => void activity.refetch()}
      windowLabel="most recent"
      emptyText="Nothing yet. As you approve proposals, Peakhour's work shows up here."
    />
  );
}

function StoresCard() {
  const stores = useCommerceStores();
  const active = useActiveStore();
  const summary = useCommerceSummary();
  const catalog = useCommerceCatalog(1, 100);
  const { formatNumber, formatRelativeTime } = useLocale();

  const store = active.store ?? stores.data?.[0] ?? null;
  const sync = useSyncStatus(false);
  const failed = sync.data?.failedAt && (!sync.data.syncedAt || new Date(sync.data.failedAt) > new Date(sync.data.syncedAt)) ? sync.data : null;
  // "Synced": a full check has run and the last one did not fail (the card says what failed otherwise)
  const needs = catalog.data ? catalog.data.items.filter((i) => listingBand(i.health.qualityScore) === "needs_work").length : null;
  const capped = catalog.data ? catalog.data.total > catalog.data.items.length : false;

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Stores</h2>
        <span className="ml-auto text-sm"><Link href="/dashboard/integrations" className="underline-offset-2 hover:underline">Connected accounts</Link></span>
      </div>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))]">
        {stores.isPending ? (
          <Tile label="Store" na="Loading your store" />
        ) : stores.isError || !store ? (
          <Tile label="Store" na={stores.isError ? "Couldn't read your connected store. Try again from Connected accounts." : "No store is connected yet."} />
        ) : (
          <div className="flex flex-col gap-0.5 rounded-lg border bg-card px-3.5 py-3" data-slot="tile">
            <span className="text-sm text-muted-foreground">{store.platform === "woocommerce" ? "WooCommerce" : "Shopify"} · {store.shopDomain}</span>
            <span className="font-display text-2xl font-semibold leading-tight">Connected</span>
            <span className="text-micro text-muted-foreground">{store.name}</span>
            {/* The sync read is the active store's: the line shows only when the card is that store. */}
            {active.store?.merchantId === store.merchantId && (
            <span className="text-micro text-muted-foreground" data-slot="store-sync-note">
              {failed
                ? `The last check failed${failed.failReason ? `: ${failed.failReason}` : "."}`
                : `${STORE_SYNC_NOTE}${sync.data?.syncedAt ? ` Last full check ${formatRelativeTime(sync.data.syncedAt)}.` : ""}`}
            </span>
            )}
          </div>
        )}
        <Tile
          label="Products"
          href="/dashboard/commerce/products"
          value={summary.data ? formatNumber(summary.data.inventory.scanned) : undefined}
          na={summary.isError ? "Couldn't read your products." : summary.isPending ? "Loading products" : undefined}
          source={
            <span className="flex flex-wrap items-center gap-1.5">
              <span>{stockSplitLine(summary.data?.inventory, formatNumber) ?? "in your store catalogue"}</span>
              {showSyncedPill(sync.data, store?.merchantId, active.store?.merchantId) && <StatusPill tone="ok">Synced</StatusPill>}
            </span>
          }
        />
        <Tile
          label="Listings that need work"
          href="/dashboard/commerce/products?filter=needs_work"
          value={needs === null ? undefined : formatNumber(needs)}
          na={catalog.isError ? "Couldn't read your listings." : catalog.isPending ? "Loading listings" : undefined}
          source={capped ? "in the first 100 products · fix in Products" : "weak titles, short descriptions, missing photos · fix in Products"}
        />
      </div>
      <div className="flex flex-col gap-1 border-t pt-3">
        <b className="text-sm">Sales by owner (paid orders)</b>
        <span className="text-micro text-muted-foreground">Each paid order counts once: Growth credited it, else a post did, else it belongs to the store itself.</span>
        {/* The shared sold rule counts a WooCommerce `processing` order as paid; Orders counts its cash only once fulfilled. */}
        {stores.data?.some((x) => x.platform === "woocommerce") && <span className="text-micro text-muted-foreground">A WooCommerce cash-on-delivery order counts here as soon as it is processing. Orders counts its cash as collected only once it is fulfilled, so the two can differ.</span>}
        <SalesByOwner />
        <span className="flex flex-wrap gap-3 text-sm">
          <Link href="/dashboard/growth/working" className="underline-offset-2 hover:underline">Growth results</Link>
          <Link href="/dashboard/content/results" className="underline-offset-2 hover:underline">Content results</Link>
        </span>
      </div>
    </section>
  );
}

const OWNERS: Array<{ key: "store" | "growth" | "content"; label: string; href?: string }> = [
  // FIGS: ONE definition, the attribution owner rule, the same as Growth's "Sales from ads": Growth credited it, else a post credited it, else the store's own. The three add up to the total.
  { key: "growth", label: "From ads (Growth)", href: "/dashboard/growth/working" },
  { key: "content", label: "From posts (Content)", href: "/dashboard/content/results" },
  { key: "store", label: "The store itself (everything else)" },
];

/** Each paid order counts once, by the attribution owner rule: Growth credited it, else a post did, else it is the store's own. The three rows add up to the Sales tile. */
function SalesByOwner() {
  const w = useWindow(useBusinessZoneState().zone);
  const q = useSalesWindow(w);
  if (q.isPending) return <LoadingState shape="list" label="Loading the sales split" className="[&>div]:border-0 [&>div]:p-0" />;
  if (q.isError || !q.data) return <ErrorState what="the sales split by owner" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  return <OwnerRows data={q.data} words={windowWords(w)} onRetry={() => void q.refetch()} />;
}

export function OwnerRows({ data, words, onRetry }: { data: SalesWindow; words: string; onRetry?: () => void }) {
  const money = useCommerceMoney();
  const { formatNumber } = useLocale();
  if (!data.ordersRead) return <p className="text-sm text-muted-foreground">Not counted yet: connect order access to see who each sale came from.</p>;
  // a failed read is said as a failed read (never an empty split or a re-attribution), with the api's reason
  if (!data.byOwner) return <ErrorState what="the sales split by owner" reason={data.byOwnerReason ?? "Who each sale came from could not be read just now."} onRetry={onRetry} />;
  const by = data.byOwner;
  const counted = (p: OwnerPart): p is { gmvMinor: number; orderCount: number } => p.gmvMinor !== null;
  const total = [by.store, by.growth, by.content].reduce((n, p) => n + (counted(p) ? p.gmvMinor : 0), 0);
  return (
    <ul className="flex flex-col gap-2" aria-label={`Sales by owner, ${words}`}>
      {OWNERS.map((o) => {
        const part = by[o.key];
        return (
          <li key={o.key} className="flex flex-col gap-1 text-sm">
            <span className="flex flex-wrap items-baseline gap-2">
              <span className="font-medium">{o.label}</span>
              {counted(part) ? (
                <span className="ml-auto tabular-nums">{money(part.gmvMinor, data.currency)} · {formatNumber(part.orderCount)} {part.orderCount === 1 ? "order" : "orders"} · {sharePct(part.gmvMinor, total) ?? 0}%</span>
              ) : (
                <span className="ml-auto text-micro text-muted-foreground">Not counted</span>
              )}
            </span>
            {counted(part) && <Progress value={sharePct(part.gmvMinor, total) ?? 0} aria-label={`${o.label}: ${sharePct(part.gmvMinor, total) ?? 0} percent of sales`} />}
          </li>
        );
      })}
    </ul>
  );
}
