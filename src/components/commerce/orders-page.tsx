"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { TabsStrip } from "@/components/console/tabs-strip";
import { Tile, TileGrid } from "@/components/console/tile";
import { useWindow } from "@/components/console/window-picker";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired, WhenStore } from "@/components/commerce/store-required";
import { OrdersWindowPicker } from "@/components/commerce/orders-window-picker";
import { CodOrdersPage, CodSettings, FocusOrderProvider, OnHold, PayLinksProvider, RowActions, StaleNotice, WithOrdersZone, chatHref, useFocusedOrder, useLandOnOrder } from "@/components/commerce/cod-orders-page";
import { ItemGone } from "@/components/console/item-gone";
import { formatInBusinessZone } from "@/lib/zoned-format";
import { useCodOnHold, useCodOnHoldByStore, useCodOrdersPage, useCodStore } from "@/hooks/use-commerce-cod-orders";
import { isMissingRoute, useLinkedOrder, useOrdersList, useOrdersSummary } from "@/hooks/use-commerce-orders";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { ordersWindowOf } from "@/lib/orders-window";
import { orderMoney, pageRefusal, percentOf, placedWords } from "@/lib/api/commerce-cod-orders";
import { CHANNELS_WITHOUT_ORDERS, ORDER_CHANNELS, channelHasCodTools, channelOf, clampOrdersWindow, coverageLines, incompleteRead, paymentWords, rowStatus, tabOf, type MoneyPart, type OrderListRow, type OrderTotals, type OrdersChannel, type OrdersSummary, type OrdersTab } from "@/lib/api/commerce-orders";
import { windowWords } from "@/lib/api/commerce-console";

/**
 * Commerce › Orders: every order from the connected stores, prepaid and cash on delivery (owner 2026-12-24). All / Prepaid / Cash on delivery tabs and channel chips, both kept in the address.
 * The Cash on delivery tab keeps the hold, confirm and settings tools (the channels that have them). Against an api without the all-orders read, the cash-on-delivery page is drawn as before.
 */
export function OrdersPage() {
  // the header is drawn at once, above the gates: a page always opens with its title
  const [older, setOlder] = useState(false);
  return (
    <PageShell width="standard">
      <OrdersHeader older={older} />
      <CommerceGate name="Orders">
        <StoreRequired what="Orders">
          <WithOrdersZone>{(zone) => <Body zone={zone} onOlder={setOlder} />}</WithOrdersZone>
        </StoreRequired>
      </CommerceGate>
    </PageShell>
  );
}

/** The page as it was, for an api without the all-orders read; the header says so while it is drawn. */
function Older({ onOlder }: { onOlder: (older: boolean) => void }) {
  useEffect(() => {
    onOlder(true);
    return () => onOlder(false);
  }, [onOlder]);
  return <CodOrdersPage />;
}

const DESCRIPTION = "Every order from your connected stores, prepaid and cash on delivery.";
const COD_ONLY_DESCRIPTION = "Cash-on-delivery orders Peakhour confirms with the shopper on WhatsApp before you ship. The same orders and settings as the Shopify app.";

/** The header. `older` is the page as it was, for an api without the all-orders read. */
function OrdersHeader({ older = false }: { older?: boolean }) {
  return <PageHeader title="Orders" description={older ? COD_ONLY_DESCRIPTION : DESCRIPTION} actions={<WhenStore><Suspense fallback={null}><OrdersWindowPicker /></Suspense></WhenStore>} />;
}

interface Filters {
  tab: OrdersTab;
  channel: OrdersChannel;
}

/** The address, rewritten with one value changed (the default of each leaves it). */
function useSetParam() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  return (key: "tab" | "channel", value: string) => {
    const next = new URLSearchParams(params?.toString() ?? "");
    if (value === "all") next.delete(key);
    else next.set(key, value);
    const q = next.toString();
    router.replace(q ? `${pathname}?${q}` : (pathname ?? ""), { scroll: false });
  };
}

function Body({ zone, onOlder }: { zone: string; onOlder: (older: boolean) => void }) {
  const params = useSearchParams();
  const w = clampOrdersWindow(useWindow(zone), zone);
  const filters: Filters = { tab: tabOf(params?.get("tab")), channel: channelOf(params?.get("channel")) };
  const noFeed = CHANNELS_WITHOUT_ORDERS.includes(filters.channel);
  // ★Amazon is never asked for: there is nothing to read, so no zeros can come back. The "all channels" read still says whether the api has the route.
  const summary = useOrdersSummary(w, noFeed ? "all" : filters.channel);
  // ★ONCE SEEN, REMEMBERED: a refetch of a read with no data drops its error for a moment, and the older page (its pay-online link, its unsaved settings) must not be torn down for it
  const [missing, setMissing] = useState(false);
  const missingNow = !summary.data && summary.isError && isMissingRoute(summary.error);
  if (missingNow && !missing) setMissing(true);
  if (!summary.data && (missing || missingNow)) {
    return <Older onOlder={onOlder} />;
  }
  return (
    // ★ABOVE THE CHANNEL CHECK: a pay-online link is shown once, so it outlives a look at another chip
    <PayLinksProvider>
      <ChannelChips channel={filters.channel} />
      {noFeed ? (
        <EmptyState
          title="Amazon isn't available yet"
          text="Peakhour needs Amazon's approval to read orders. Once connected, prepaid and cash-on-delivery orders appear here with the rest, and in the same totals."
        />
      ) : (
        <Orders zone={zone} w={w} filters={filters} summary={summary} />
      )}
    </PayLinksProvider>
  );
}

function ChannelChips({ channel }: { channel: OrdersChannel }) {
  const set = useSetParam();
  return (
    <div role="group" aria-label="Sales channel" className="flex flex-wrap gap-2">
      {ORDER_CHANNELS.map((c) => (
        <Button key={c.key} size="sm" variant={c.key === channel ? "default" : "outline"} className="rounded-full" aria-pressed={c.key === channel} onClick={() => set("channel", c.key)}>
          {c.label}
        </Button>
      ))}
    </div>
  );
}

function Orders({ zone, w, filters, summary }: { zone: string; w: ReturnType<typeof useWindow>; filters: Filters; summary: ReturnType<typeof useOrdersSummary> }) {
  const params = useSearchParams();
  const set = useSetParam();
  const [wanted, setWanted] = useState<string | null>(() => params?.get("order") || null);
  const [includeTest, setIncludeTest] = useState(false);
  const data = summary.data?.available ? summary.data : null;
  const list = useOrdersList(w, { ...filters, includeTest });
  const pages = list.data?.pages ?? [];
  const rows = pages.flatMap((p) => (p.available ? p.rows : []));

  // the cash-on-delivery tools act on one store that has them; a channel without them (WooCommerce) draws none
  const codStore = useCodStore();
  // ★AN UNKNOWN STORE (the store list could not be read) may have the tools: the cash-on-delivery read decides
  const hasTools = (!codStore.store || channelHasCodTools(codStore.store.platform)) && (filters.channel === "all" || channelHasCodTools(filters.channel));
  // ★ONE ANSWER for everything the tools draw (the tile, On hold, the settings): refused or not connected draws none of them
  const tools = filters.tab === "cod" && hasTools;
  const win = ordersWindowOf(params ?? new URLSearchParams(), new Date(), zone);
  const codPage = useCodOrdersPage(win.kind === "range" ? { from: win.from, to: win.to } : win.days, tools);
  // ★THE LAST STORE'S OR WINDOW'S PAGE (`keepPreviousData`) says nothing here: not its figure, not its WhatsApp state. The sections stay mounted while the next one loads.
  const page = codPage.isPlaceholderData ? undefined : codPage.data;
  const refusal = tools && codPage.isError && !codPage.data ? pageRefusal(codPage.error) : null;
  const notConnected = tools && !!page && !page.connected;
  const ready = tools && !refusal && !notConnected && !codPage.isPending;
  const whatsappOff = page?.whatsapp?.state === "not_connected";
  // ★ON HOLD IS DRAWN WHENEVER SOMETHING IS HELD (or could not be read), WhatsApp or not: the banner leads here
  const held = useCodOnHold(ready);
  const onHold = ready && (!whatsappOff || (held.data?.rows.length ?? 0) > 0 || held.isError);

  const chosen = ORDER_CHANNELS.find((c) => c.key === filters.channel)!.label;
  if (data && filters.channel !== "all" && !data.connected.some((c) => c.channel === filters.channel)) {
    return <EmptyState title={`${chosen} isn't connected`} text={`Connect ${chosen} to this business to see its orders here.`} action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect a store</Link></Button>} />;
  }
  const counts = data?.counts;
  const some = (n: number | null | undefined) => n ?? undefined;
  // a count is said only when it is the whole: with nothing read, or nothing found in a period read in part, there is no 0 to show
  const counted = !!data && data.ordersRead && (data.totals.length > 0 || !incompleteRead(data));
  const tabs = [
    { key: "all", label: "All", count: counted ? some(counts!.orders) : undefined },
    { key: "prepaid", label: "Prepaid", count: counted ? some(counts!.prepaid) : undefined },
    { key: "cod", label: "Cash on delivery", count: counted ? some(counts!.cod) : undefined },
  ];
  const testPrepaid = data?.counts.testPrepaid ?? 0;
  const testOnly = !!data && filters.tab !== "cod" && testPrepaid > 0 && data.totals.every((t) => t.prepaidOrders === 0);
  const storeName = tools && (codStore.stores?.length ?? 0) > 1 ? (codStore.store as { name?: string } | null)?.name : undefined;
  return (
    <FocusOrderProvider id={wanted}>
      <div className="flex flex-col gap-4" data-orders="ready">
        <TabsStrip tabs={tabs} activeKey={filters.tab} label="Payment type" pinnedTitle="Orders" />
        {summary.isError && data && <StaleNotice what="the totals" onRetry={() => void summary.refetch()} />}
        {data && incompleteRead(data) && (
          <div role="status" className="flex flex-col gap-1 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
            {coverageLines(data, dayWords).map((line) => <p key={line}>{line}</p>)}
            <p><button type="button" className="underline underline-offset-2" onClick={() => void summary.refetch()}>Try again</button></p>
          </div>
        )}
        {/* ★A FAILED OR PENDING READ COSTS THE TILES ONLY: the tabs, the list and the settings (and what was typed in them) stay */}
        {!data ? (
          summary.isError ? <ErrorState what="your orders" reason="Nothing was changed, and no totals are shown until they load." onRetry={() => void summary.refetch()} /> : <LoadingState shape="tiles" label="Loading your orders" />
        ) : filters.tab === "cod" ? (
          <CodTiles data={data} w={w} report={ready ? (page?.report ?? undefined) : undefined} confirmed={ready} pending={codPage.isPending || codPage.isPlaceholderData} storeName={storeName} />
        ) : (
          <Tiles data={data} w={w} tab={filters.tab} />
        )}
        {filters.tab === "all" && data?.ordersRead && data.totals.filter((t) => t.currency && t.valueMinor > 0).map((t) => <Split key={t.currency} t={t} data={data} />)}
        {/* ★a linked order that On hold draws is not drawn again in its own card */}
        {wanted && <Linked id={wanted} ids={[...rows.map((r) => r.id), ...(onHold ? (held.data?.rows ?? []).map((r) => r.id) : [])]} pending={list.isPending || (tools && codPage.isPending) || (onHold && held.isPending)} onClear={() => setWanted(null)} />}
        {hasTools && (filters.tab === "all" || ready) && <HeldBanner others={filters.tab === "cod"} onSee={() => set("tab", "cod")} />}
        {testOnly && (
          <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
            <b>{testPrepaid} prepaid {testPrepaid === 1 ? "order is a test order, so it isn't" : "orders are test orders, so they aren't"} in your sales.</b>{" "}
            {testPrepaid === 1 ? "It was" : "They were"} paid with Shopify&apos;s test payment. The first real online payment will count here.
          </p>
        )}
        {filters.tab === "cod" && !channelHasCodTools(filters.channel) && filters.channel !== "all" && (
          <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">WhatsApp confirmation and holds work with Shopify orders for now. {chosen} COD orders are listed and counted here.</p>
        )}
        {tools && refusal && <EmptyState title={refusal.title} text={refusal.text} />}
        {tools && notConnected && <EmptyState title="Your store isn't connected" text="Connect a Shopify store to this business to confirm and hold its cash-on-delivery orders." action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect a store</Link></Button>} />}
        {ready && whatsappOff && (
          <EmptyState
            title="Connect WhatsApp to confirm cash-on-delivery orders"
            text="Orders still come in and ship as usual. Confirmations start once WhatsApp is connected."
            action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect WhatsApp</Link></Button>}
          />
        )}
        {onHold && <OnHold store={storeName} />}
        <List list={list} rows={rows} tab={filters.tab} testCount={(filters.tab === "all" ? counts?.test : filters.tab === "cod" ? counts?.testCod : counts?.testPrepaid) ?? 0} cancelled={(filters.tab === "all" ? counts?.cancelled : filters.tab === "cod" ? counts?.cancelledCod : counts?.cancelledPrepaid) ?? 0} includeTest={includeTest} onTest={() => setIncludeTest((v) => !v)} />
        {ready && <CodSettings store={storeName} />}
      </div>
    </FocusOrderProvider>
  );
}

/** A day in the business's zone, for "read only from" and "last checked". */
const dayWords = (iso: string) => formatInBusinessZone(iso, [], { day: "numeric", month: "short", year: "numeric" });

/** The order a link names: marked in the list when the list draws it, else read from its own store and shown here. ★"Gone" only when the api says the business has no such order. */
function Linked({ id, ids, pending, onClear }: { id: string; ids: readonly string[]; pending: boolean; onClear: () => void }) {
  const listed = ids.includes(id);
  const needOne = !pending && !listed;
  const one = useLinkedOrder(id, needOne);
  const gone = (one.error as { code?: string } | null)?.code === "ORDER_NOT_FOUND";
  useLandOnOrder(id, !pending && (listed || !!one.data || gone));
  if (!needOne) return null;
  return (
    <section aria-label="The order from your link" className="flex flex-col gap-2">
      {one.data ? (
        <div className="rounded-lg border bg-card">
          {one.data.codUnavailable && <div className="px-4 pt-3"><ErrorState what="the cash-on-delivery status of this order" reason="Its buttons are missing until it loads." onRetry={() => void one.refetch()} /></div>}
          <OrderTable rows={[one.data.row]} actions />
        </div>
      ) : gone ? (
        <ItemGone title="This order is gone or not this store's" text="It may have been removed, or it belongs to another business." onBack={{ label: "Back to Orders", run: onClear }} />
      ) : one.isError ? (
        <ErrorState what="that order" reason="It could not be read just now. Nothing was changed." onRetry={() => void one.refetch()} />
      ) : (
        <LoadingState shape="list" label="Loading that order" />
      )}
    </section>
  );
}

/** The held orders of every store with the tools, with the way to them. `others`: on the Cash on delivery tab, only the stores whose On hold section is not the one drawn. */
function HeldBanner({ others, onSee }: { others: boolean; onSee: () => void }) {
  const stores = useCodOnHoldByStore();
  const { pick } = useCodStore();
  const several = stores.length > 1;
  const shown = stores.filter((s) => !(others && s.current));
  const held = shown.map((s) => ({ ...s, n: s.q.data?.rows.length ?? 0, atLeast: !!s.q.data?.atLeast })).filter((s) => s.n > 0);
  // a failed read is said, so its holds are not silently missing; one store's is also said by its On hold section, where that is the one drawn (`others` leaves it out)
  // ★a final refusal (no WhatsApp in this country, not a Shopify store) is an answer: that store holds nothing for us, and a retry would not change it
  const failed = shown.filter((s) => s.q.isError && !s.q.data && !pageRefusal(s.q.error));
  const n = held.reduce((t, s) => t + s.n, 0);
  const atLeast = held.some((s) => s.atLeast);
  const see = () => {
    if (held[0] && !held.some((s) => s.current)) pick(held[0].id);
    onSee();
  };
  return (
    <>
      {n > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-brand-soft px-4 py-3 text-sm">
          <span>
            <b>{n}{atLeast ? "+" : ""} cash-on-delivery {n === 1 && !atLeast ? "order is" : "orders are"} on hold{several ? ` (${held.map((s) => `${s.name} ${s.n}${s.atLeast ? "+" : ""}`).join(", ")})` : ""}.</b>{" "}
            {n === 1 && !atLeast ? "It doesn't ship" : "They don't ship"} until you decide or the shopper confirms.
          </span>
          <Button size="sm" variant="outline" onClick={see}>{others ? `Show ${held[0]!.name}` : "See them"}</Button>
        </div>
      )}
      {failed.map((s) => (
        <p key={s.id} role="status" className="text-sm">
          Couldn&apos;t check {s.name || "your store"} for held orders.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => void s.q.refetch()}>Try again</button>
        </p>
      ))}
    </>
  );
}

/** Money of each currency in turn, joined, never added. `atLeast` when some of it is not known. */
export function useOrderAmounts() {
  const money = useCommerceMoney();
  return (totals: readonly OrderTotals[], pick: (t: OrderTotals) => MoneyPart | { amountMinor: number; unknownOrders: number }): string => {
    return totals
      .map((t) => {
        const p = pick(t);
        // ★NO CURRENCY, NO SYMBOL: a figure is never printed in a currency nobody told us
        if (!t.currency) return "an amount in an unknown currency";
        return `${p.unknownOrders > 0 ? "at least " : ""}${money(p.amountMinor, t.currency, { decimals: true })}`;
      })
      .join(" + ");
  };
}

const valueOf = (t: OrderTotals) => ({ amountMinor: t.valueMinor, unknownOrders: t.unknownOrders });
const NOT_READ = "Not read yet";
/** Why a tile has no figure: nothing read, or a period read only in part with nothing found in it (never a 0). */
const noFigure = (data: Extract<OrdersSummary, { available: true }>) => (!data.ordersRead ? NOT_READ : data.totals.length === 0 && incompleteRead(data) ? "Not fully read" : undefined);
const ordersWord = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;
const sumOf = (totals: readonly OrderTotals[], pick: (t: OrderTotals) => number) => totals.reduce((n, t) => n + pick(t), 0);

// ★A tile with no figure has no caption either: "0 orders" under "Not fully read" would be the zero the value refuses to say.
function Tiles({ data, w, tab }: { data: Extract<OrdersSummary, { available: true }>; w: ReturnType<typeof useWindow>; tab: OrdersTab }) {
  const amounts = useOrderAmounts();
  const money = useCommerceMoney();
  const { formatNumber } = useLocale();
  const totals = data.totals;
  const na = noFigure(data);
  const value = (pick: (t: OrderTotals) => MoneyPart | { amountMinor: number; unknownOrders: number }) => (totals.length ? amounts(totals, pick) : "No orders");
  // ★no totals with orders read = a read store with no currency yet: "No orders", never a symbol we don't know
  const n = (pick: (t: OrderTotals) => number) => sumOf(totals, pick);
  if (tab === "all") {
    return (
      <TileGrid>
        <Tile label="Order value" na={na} value={value(valueOf)} source={na ? undefined : `${ordersWord(data.counts.orders ?? 0)} placed · ${windowWords(w)}`} />
        <Tile label="Prepaid received" na={na} value={value((t) => t.prepaid)} source={na ? undefined : `${ordersWord(n((t) => t.prepaid.orders))}, paid online`} />
        <Tile label="COD collected" na={na} value={value((t) => t.codCollected)} source={na ? undefined : `${ordersWord(n((t) => t.codCollected.orders))}, marked paid`} />
        <Tile label="COD to collect" na={na} value={value((t) => t.codToCollect)} source={na ? undefined : `${ordersWord(n((t) => t.codToCollect.orders))}, not paid yet`} />
      </TileGrid>
    );
  }
  const share = percentOf(data.counts.prepaid ?? 0, data.counts.orders ?? 0);
  const switched = n((t) => t.switched.orders);
  const average = totals.filter((t) => t.currency && t.prepaid.orders - t.prepaid.unknownOrders > 0).map((t) => money(Math.round(t.prepaid.amountMinor / (t.prepaid.orders - t.prepaid.unknownOrders)), t.currency, { decimals: true }));
  return (
    <TileGrid>
      <Tile label="Prepaid orders" na={na} value={data.counts.prepaid === null ? undefined : formatNumber(data.counts.prepaid)} source={na ? undefined : share === null ? "no orders yet" : `${share}% of ${ordersWord(data.counts.orders ?? 0)}`} />
      <Tile label="Received" na={na} value={value((t) => t.prepaid)} source={na ? undefined : "paid online"} />
      <Tile label="Average order" na={na} value={average.length ? average.join(" + ") : "—"} source={na ? undefined : "received ÷ orders"} />
      {switched > 0 && <Tile label="Switched from COD" na={na} value={formatNumber(switched)} source={na ? undefined : `${amounts(totals, (t) => t.switched)} · included in these totals`} />}
    </TileGrid>
  );
}

function CodTiles({ data, w, report, confirmed, pending, storeName }: { data: Extract<OrdersSummary, { available: true }>; w: ReturnType<typeof useWindow>; report: CodReport | undefined; confirmed: boolean; pending: boolean; storeName?: string }) {
  const amounts = useOrderAmounts();
  const { formatNumber } = useLocale();
  const totals = data.totals;
  const na = noFigure(data);
  const value = (pick: (t: OrderTotals) => MoneyPart) => (totals.length ? amounts(totals, pick) : "No orders");
  const share = percentOf(data.counts.cod ?? 0, data.counts.orders ?? 0);
  return (
    <TileGrid>
      <Tile label="COD orders" na={na} value={data.counts.cod === null ? undefined : formatNumber(data.counts.cod)} source={na ? undefined : share === null ? `no orders yet · ${windowWords(w)}` : `${share}% of ${ordersWord(data.counts.orders ?? 0)}`} />
      <Tile label="Collected" na={na} value={value((t) => t.codCollected)} source={na ? undefined : ordersWord(sumOf(totals, (t) => t.codCollected.orders))} />
      <Tile label="To collect" na={na} value={value((t) => t.codToCollect)} source={na ? undefined : ordersWord(sumOf(totals, (t) => t.codToCollect.orders))} />
      {confirmed && <ConfirmedTile report={report} pending={pending} storeName={storeName} />}
    </TileGrid>
  );
}

type CodReport = NonNullable<NonNullable<ReturnType<typeof useCodOrdersPage>["data"]>["report"]>;

/** The cash-on-delivery report's own figure, for the store whose tools are on the page. It counts both ways of confirming, and says so once. */
function ConfirmedTile({ report, pending, storeName }: { report: CodReport | undefined; pending: boolean; storeName?: string }) {
  const share = report ? percentOf(report.confirmed, report.received) : null;
  return (
    <Tile
      label="Confirmed by the shopper"
      value={report ? report.confirmed : undefined}
      na={report ? undefined : pending ? "Loading" : "Couldn't be read just now"}
      source={report ? `${share !== null ? `${share}% · ` : ""}on WhatsApp or by paying online${storeName ? ` · ${storeName}` : ""}` : undefined}
    />
  );
}

const SEGMENTS = [
  { key: "prepaid", label: "Prepaid", cls: "bg-success" },
  { key: "codCollected", label: "COD collected", cls: "bg-warning" },
  { key: "codToCollect", label: "COD to collect", cls: "bg-muted-foreground/30" },
  { key: "prepaidPending", label: "Payment pending", cls: "bg-state-info" },
  { key: "statusUnknown", label: "Status not known", cls: "bg-foreground/40" },
  { key: "adjusted", label: "Part paid, refunded or voided", cls: "bg-destructive" },
] as const;

/** How one currency's order value splits, with the channels under it. */
function Split({ t, data }: { t: OrderTotals; data: Extract<OrdersSummary, { available: true }> }) {
  const money = useCommerceMoney();
  const m = (minor: number) => money(minor, t.currency, { decimals: true });
  // the last three are drawn only when there is something in them
  const shown = SEGMENTS.filter((s) => (s.key === "prepaidPending" || s.key === "statusUnknown" || s.key === "adjusted" ? t[s.key].orders > 0 : true));
  const spoken = shown.map((s) => `${s.label} ${m(t[s.key].amountMinor)}`).join(", ");
  const channels = data.byChannel.map((c) => ({ c, x: c.totals.find((x) => x.currency === t.currency) })).filter((r) => r.x);
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4" aria-label={`How ${m(t.valueMinor)} splits`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base font-semibold">How {m(t.valueMinor)} splits</h2>
        <span className="text-sm text-muted-foreground">{m(t.prepaid.amountMinor + t.codCollected.amountMinor)} received so far</span>
      </div>
      <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={spoken}>
        {shown.map((s) => (t[s.key].amountMinor > 0 ? <span key={s.key} className={s.cls} style={{ width: `${(t[s.key].amountMinor / t.valueMinor) * 100}%` }} /> : null))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {shown.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2.5 rounded-sm ${s.cls}`} />
            {s.label}
          </li>
        ))}
      </ul>
      {t.prepaidPending.orders > 0 && <p className="text-sm">Payment pending: {m(t.prepaidPending.amountMinor)} · {ordersWord(t.prepaidPending.orders)}, prepaid, not paid yet.</p>}
      {t.statusUnknown.orders > 0 && <p className="text-sm">Status not known: {m(t.statusUnknown.amountMinor)} · {ordersWord(t.statusUnknown.orders)}. The store uses its own status for these, so they aren&apos;t counted as paid or unpaid.</p>}
      {t.adjusted.orders > 0 && <p className="text-sm">Part paid, refunded or voided: {m(t.adjusted.amountMinor)} · {ordersWord(t.adjusted.orders)}. What was kept on these isn&apos;t recorded, so they aren&apos;t counted as received.</p>}
      {t.unknownOrders > 0 && <p className="text-micro text-muted-foreground">The amount of {ordersWord(t.unknownOrders)} isn&apos;t known, so these figures are at least this.</p>}
      {channels.length > 1 && (
        <ul className="flex flex-col divide-y border-t">
          {channels.map(({ c, x }) => (
            <li key={c.channel} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="flex flex-col">
                <span className="font-medium">{c.label}</span>
                <span className="text-muted-foreground">{x!.prepaidOrders} prepaid · {x!.codOrders} COD</span>
              </span>
              <span className="text-muted-foreground tabular-nums">{m(x!.valueMinor)} · {ordersWord(x!.orders)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const TITLES: Record<OrdersTab, string> = { all: "All orders", prepaid: "Prepaid orders", cod: "Cash-on-delivery orders" };
const NOUNS: Record<OrdersTab, string> = { all: "", prepaid: "prepaid ", cod: "cash-on-delivery " };

function List({ list, rows, tab, testCount, cancelled, includeTest, onTest }: { list: ReturnType<typeof useOrdersList>; rows: OrderListRow[]; tab: OrdersTab; testCount: number; cancelled: number; includeTest: boolean; onTest: () => void }) {
  const codUnavailable = list.data?.pages.some((p) => p.available && p.codUnavailable);
  const first = list.data?.pages[0];
  const coverage = first?.available ? first : null;
  const unread = coverage?.notRead.length ?? 0;
  const gaps = coverage ? coverageLines(coverage, dayWords).join(" ") : "";
  return (
    <section className="rounded-lg border bg-card" aria-label={TITLES[tab]}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="text-base font-semibold">{TITLES[tab]}</h2>
        {/* ★the tab's count is of counted orders; the cancelled ones are listed too */}
        {cancelled > 0 && <span className="mr-auto text-sm text-muted-foreground">also lists {cancelled} cancelled, not counted</span>}
        {testCount > 0 ? (
          <Button size="sm" variant="outline" aria-pressed={includeTest} onClick={onTest}>{includeTest ? "Hide" : "Show"} {testCount} test {testCount === 1 ? "order" : "orders"}</Button>
        ) : (
          <span className="text-sm text-muted-foreground">newest first</span>
        )}
      </div>
      {!list.data ? (
        list.isPending ? <LoadingState shape="table" label="Loading orders" /> : <div className="px-4 pb-4"><ErrorState what="these orders" reason="Nothing was changed." onRetry={() => void list.refetch()} /></div>
      ) : (
        <>
          {list.isError && <div className="px-4 pb-2"><StaleNotice what="these orders" onRetry={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())} /></div>}
          {codUnavailable && <div className="px-4 pb-2"><ErrorState what="the cash-on-delivery status of some orders" reason="Their buttons are missing until it loads." onRetry={() => void list.refetch()} /></div>}
          {rows.length === 0 ? (
            <div className="px-4 pb-4">
              {/* ★A STORE NOT READ IS NEVER "no orders" */}
              <EmptyState
                title={unread > 0 ? "These orders haven't all been read yet" : gaps ? `No ${NOUNS[tab]}orders found so far` : `No ${NOUNS[tab]}orders in this period`}
                text={gaps || (testCount > 0 && !includeTest ? `There ${testCount === 1 ? "is 1 test order, which isn't" : `are ${testCount} test orders, which aren't`} counted.` : "Pick a longer period to see earlier orders.")}
              />
            </div>
          ) : (
            <OrderTable rows={rows} actions={tab === "cod"} />
          )}
          {list.hasNextPage && <div className="px-4 py-3"><Button variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? "Loading…" : "Show more"}</Button></div>}
        </>
      )}
    </section>
  );
}

function OrderTable({ rows, actions }: { rows: readonly OrderListRow[]; actions: boolean }) {
  return (
    <Table className="min-w-[760px]">
      <TableHeader>
        <TableRow>
          <TableHead>Order</TableHead>
          <TableHead>Shopper</TableHead>
          <TableHead>Channel</TableHead>
          <TableHead>Payment</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Placed</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => <Row key={r.id} r={r} actions={actions} />)}
      </TableBody>
    </Table>
  );
}

/** One order. The cash-on-delivery buttons are drawn on the Cash on delivery tab, on the order a link named, and on any tab for an order switched to paid online that is still held. */
function Row({ r, actions }: { r: OrderListRow; actions: boolean }) {
  const focused = useFocusedOrder(r.id);
  const status = rowStatus(r);
  const off = r.status === "cancelled" || r.status === "test";
  // ★SWITCHED TO PAID AND STILL HELD: it is under Prepaid now, so this is the only row that can release it
  const stillHeld = r.type === "prepaid" && !!r.cod && (r.cod.actions.releaseHold || r.cod.holdNote?.state === "held");
  const act = actions || focused || stillHeld;
  const chat = focused && r.cod?.request && r.cod.conversationId ? chatHref(r.cod.conversationId) : null;
  return (
    <TableRow data-order-id={r.id} aria-current={focused ? "true" : undefined} className={`${off ? "text-muted-foreground" : ""}${focused ? " ring-2 ring-primary/40" : ""}`}>
      <TableCell className="align-top">
        {r.adminUrl ? <a href={r.adminUrl} target="_blank" rel="noreferrer" className="font-semibold underline-offset-2 hover:underline">{r.number}</a> : <span className="font-semibold">{r.number}</span>}
        {r.items && <span className="block text-sm text-muted-foreground">{r.items}</span>}
        {act && r.cod?.holdNote?.state === "held" && <span className="block text-sm text-muted-foreground">{r.cod.holdNote.why}</span>}
        {act && r.cod && <RowActions row={{ ...r.cod, adminUrl: null }} chat={chat} merchantId={r.merchantId} />}
      </TableCell>
      <TableCell className="align-top">{r.customerName ?? "Not available"}</TableCell>
      <TableCell className="align-top">{r.label}</TableCell>
      <TableCell className="align-top">
        {r.type === "cod" ? "COD" : "Prepaid"}
        <span className="block text-sm text-muted-foreground">{paymentWords(r)}</span>
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">{orderMoney(r.amount)}</TableCell>
      <TableCell className="whitespace-nowrap align-top">{placedWords(r.placedAt)}</TableCell>
      <TableCell className="align-top"><StatusPill tone={status.tone}>{status.words}</StatusPill></TableCell>
    </TableRow>
  );
}
