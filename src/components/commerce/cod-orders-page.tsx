"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { ordersWindowOf, type OrdersWindow } from "@/lib/orders-window";
import { useOrdersZoneState } from "@/components/commerce/orders-window-picker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { ItemGone } from "@/components/console/item-gone";
import { ApiError } from "@/lib/api";
import { useCodOnHold, useCodOrder, useCodOrderAction, useCodOrdersPage, useCodOrdersTable, useCodStore, useCodWritesStatus, useMakePayOnlineLink, useSaveCodSettings } from "@/hooks/use-commerce-cod-orders";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { NOTIFY_CANCEL_LABEL, cancelNotifyLine } from "@/lib/inbox-order-actions";
import { orderMoney, pageRefusal, parseReturnCost, percentOf, placedWords, recentFilter, statusTone, statusWords, type CodOrderRow, type CodOrdersPage as PageData, type CodWriteAnswer, type CodWritesStatus } from "@/lib/api/commerce-cod-orders";

/**
 * Commerce › Orders (cash on delivery): what Peakhour did with cash-on-delivery orders, the ones it is holding, the recent ones, and the settings.
 * The figures, the rows, the buttons and the settings are the Shopify app's own Orders page, read and written through the same api handlers.
 * Money buttons and the settings save are for owners and admins (the api refuses anyone else; the buttons say so instead of hiding).
 */
export function CodOrdersPage() {
  return (
    <CommerceGate name="Orders">
      <StoreRequired what="Orders">
        <Body />
      </StoreRequired>
    </CommerceGate>
  );
}

/** A refresh that failed while the page still has what it read: a small notice, never a blank page. */
export function StaleNotice({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <p role="status" className="text-micro text-muted-foreground" data-slot="stale-notice">
      {"Couldn't refresh "}{what} just now, so this may be out of date.{" "}
      <button type="button" className="underline underline-offset-2" onClick={onRetry}>Try again</button>
    </p>
  );
}

function Body() {
  return <WithOrdersZone>{(zone) => <OrdersBody zone={zone} />}</WithOrdersZone>;
}

/** The page's gate on the business's zone: `children` is drawn only once it is known. */
export function WithOrdersZone({ children }: { children: (zone: string) => React.ReactNode }) {
  // ★NO WINDOW, AND NO ORDERS READ, UNTIL THE BUSINESS ZONE IS KNOWN: "today" and the custom range's end come from it, and a window built on the browser's zone would be the wrong day (and a wrong query that is then redone).
  const { zone, status, retry, unset } = useOrdersZoneState();
  if (zone === null) {
    if (status === "error") return <ErrorState what="your business time zone" reason="Orders need it to know which day is today. Nothing was changed." onRetry={retry} />;
    if (status === "pending") return <LoadingState shape="tiles" label="Loading your orders" />;
    // ★NO BUSINESS OPEN: nothing to ask for, the page's own "pick a business" state draws (the zone prompt is for a business that holds no zone)
    if (!unset) return <EmptyState title="Pick a business" text="Orders belong to a business. Open one to see its orders." />;
    // read and settled, and the business holds no zone (none chosen, none from its store, no default for its country): ask for one rather than build "today" on the browser's
    return (
      <EmptyState
        title="Pick your business time zone"
        text="Orders need it to know which day is today. Nothing is read until you pick one."
        action={<Button asChild size="sm"><Link href="/dashboard/settings">Open Settings</Link></Button>}
      />
    );
  }
  return <>{children(zone)}</>;
}

function OrdersBody({ zone }: { zone: string }) {
  // the report's window is the page's picker (30 days on a Commerce page); the list below it is "recent" and keeps its own
  const params = useSearchParams();
  const win = ordersWindowOf(params ?? new URLSearchParams(), new Date(), zone);
  const page = useCodOrdersPage(win.kind === "range" ? { from: win.from, to: win.to } : win.days);
  // the last page that loaded: a custom range the api refuses is a problem for the tiles, not for the page
  const [good, setGood] = useState<PageData | null>(null);
  if (page.data && page.data !== good) setGood(page.data);
  if (page.data) return <Loaded data={page.data} win={win} stale={page.isError ? () => void page.refetch() : null} />;
  if (page.isPending) return <LoadingState shape="tiles" label="Loading your orders" />;
  if (win.kind === "range" && good) return <Loaded data={{ ...good, report: null }} win={win} stale={null} rangeProblem={rangeRefusal(page.error)} />;
  const refusal = pageRefusal(page.error);
  if (refusal) {
    return <EmptyState title={refusal.title} text={refusal.text} action={refusal.connect ? <Button asChild size="sm"><Link href="/dashboard/integrations">Connect a store</Link></Button> : undefined} />;
  }
  return <ErrorState what="your orders" reason="Nothing was changed." onRetry={() => void page.refetch()} />;
}

/** The pay-online links made this visit, held above every list that draws a row. */
export function PayLinksProvider({ children }: { children: React.ReactNode }) {
  const [links, setLinks] = useState<Record<string, NonNullable<CodWriteAnswer["link"]>>>({});
  return <LinksContext.Provider value={{ links, keep: (id, l) => setLinks((p) => ({ ...p, [id]: l })) }}>{children}</LinksContext.Provider>;
}

/** The pay-online links made this visit, by order. ★HELD HERE, not in the row: a press refreshes the lists and the row may unmount, and the link is shown once and never stored. */
const LinksContext = createContext<{ links: Record<string, NonNullable<CodWriteAnswer["link"]>>; keep: (id: string, l: NonNullable<CodWriteAnswer["link"]>) => void }>({ links: {}, keep: () => {} });

function Loaded({ data, win, stale, rangeProblem }: { data: PageData; win: OrdersWindow; stale: (() => void) | null; rangeProblem?: string }) {
  const [links, setLinks] = useState<Record<string, NonNullable<CodWriteAnswer["link"]>>>({});
  const params = useSearchParams();
  const [wanted, setWanted] = useState<string | null>(() => params?.get("order") || null);
  if (!data.connected) {
    return <EmptyState title="Your store isn't connected" text="Connect a Shopify store to this business to see its cash-on-delivery orders." action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect a store</Link></Button>} />;
  }
  const recent = recentFilter(data.table?.filters ?? []);
  return (
    <LinksContext.Provider value={{ links, keep: (id, l) => setLinks((p) => ({ ...p, [id]: l })) }}>
      <FocusOrderProvider id={wanted}>
      <div className="flex flex-col gap-6" data-cod-orders="ready">
        {stale && <StaleNotice what="your orders" onRetry={stale} />}
        {data.whatsapp?.state === "not_connected" && (
          <EmptyState
            title="Connect WhatsApp to confirm cash-on-delivery orders"
            text="Orders still come in and ship as usual. Confirmations start once WhatsApp is connected."
            action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect WhatsApp</Link></Button>}
          />
        )}
        <Tiles report={data.report} win={win} problem={rangeProblem} />
        {wanted && <LinkedOrder id={wanted} recent={recent} showHeld={data.whatsapp?.state !== "not_connected"} onClear={() => setWanted(null)} />}
        {data.whatsapp?.state !== "not_connected" && <OnHold />}
        {recent && <Recent filter={recent} />}
        <CodSettings />
      </div>
      </FocusOrderProvider>
    </LinksContext.Provider>
  );
}

/** The api's own sentence for a custom range it refused (a 400), else a plain one. Shown in the tiles only. */
function rangeRefusal(error: unknown): string {
  const m = error instanceof Error ? error.message.trim() : "";
  return m ? `That range couldn't be read: ${m}` : "That range couldn't be read. Pick another.";
}

function Tiles({ report, win, problem }: { report: PageData["report"]; win: OrdersWindow; problem?: string }) {
  const na = problem ?? "Couldn't be read just now";
  // the caption is what the api READ (`report.days`): a custom range says its dates only when the api read all of it
  const readDays = report?.days ?? win.days;
  const last = win.kind === "range" && readDays === win.days ? `${win.from} to ${win.to}` : `last ${readDays} days`;
  const share = report ? percentOf(report.received, report.allOrders) : null;
  const confirmedShare = report ? percentOf(report.confirmed, report.received) : null;
  const money = report?.prepaid?.collected;
  const paid = money && money.amount != null && money.currency ? `${money.atLeast ? "at least " : ""}${orderMoney({ amount: String(money.amount), currency: money.currency })} · ` : "";
  return (
    <TileGrid>
      <Tile label="Cash-on-delivery orders" value={report ? report.received : undefined} na={report ? undefined : na} source={report && share !== null && report.allOrders ? `${share}% of ${report.allOrders} orders · ${last}` : last} />
      <Tile label="Confirmed by the shopper" value={report ? report.confirmed : undefined} na={report ? undefined : na} source={confirmedShare !== null ? `${confirmedShare}% · on WhatsApp or by paying online` : "on WhatsApp or by paying online"} />
      <Tile label="Cancelled before shipping" value={report ? report.cancelled.total : undefined} na={report ? undefined : na} source="no parcel sent out and back" />
      <Tile label="Switched to paying online" value={report?.prepaid ? report.prepaid.orders : undefined} na={report?.prepaid ? undefined : report ? "Not measured for this store" : na} source={report?.prepaid ? `${paid}after the pay-online link` : undefined} />
    </TileGrid>
  );
}

function SectionHead({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h2 className="text-base font-semibold">{title}</h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

export function OnHold({ store }: { /** Named when the business has more than one store. */ store?: string } = {}) {
  const q = useCodOnHold();
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4" aria-label="On hold">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base font-semibold">On hold{store ? ` · ${store}` : ""}</h2>
        {q.data && q.data.rows.length > 0 && <p className="text-sm text-muted-foreground">{q.data.rows.length}{q.data.atLeast ? "+" : ""} · not shipped until you decide or the shopper confirms</p>}
      </div>
      {q.data ? (
        <>
          {q.isError && <StaleNotice what="held orders" onRetry={() => void q.refetch()} />}
          {q.data.rows.length === 0 ? (
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium">Nothing on hold</p>
              <p className="text-sm text-muted-foreground">Orders that look risky, or that the shopper declines, wait here until you decide.</p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y">
              {q.data.rows.map((r) => <HeldItem key={r.id} row={r} />)}
            </ul>
          )}
          {q.data.atLeast && <p className="text-micro text-muted-foreground">More orders may be on hold than are listed. Release or cancel some to see the rest.</p>}
        </>
      ) : q.isPending ? (
        <LoadingState shape="list" label="Loading held orders" />
      ) : (
        <ErrorState what="held orders" reason="Nothing was changed." onRetry={() => void q.refetch()} />
      )}
    </section>
  );
}

const noAdmin = "Only an owner or admin can do this.";
const noEditor = "Only an editor, admin or owner can do this.";

/** The chat with the shopper, in the Inbox. */
export const chatHref = (conversationId: string) => `/dashboard/inbox?tab=conversations&thread=${encodeURIComponent(conversationId)}`;

/**
 * `?order=<id>` (an Inbox request's order label links here). The id is read ONCE on arrival and kept for the visit: the row with that id is marked wherever it is drawn (held or recent),
 * and the page scrolls to it once, then drops `order` from the address so a refresh or Back does not scroll again. See {@link LinkedOrder}.
 */
const FocusContext = createContext<string | null>(null);
export function FocusOrderProvider({ id, children }: { id: string | null; children: React.ReactNode }) {
  return <FocusContext.Provider value={id}>{children}</FocusContext.Provider>;
}
export function useFocusedOrder(id: string): boolean {
  return useContext(FocusContext) === id;
}

/** Where the page scrolls: the row (or the linked order's card) marked with that id. */
const markedElement = (id: string) => document.querySelector<HTMLElement>(`[data-order-id="${id.replace(/[^0-9A-Za-z_-]/g, "")}"]`);

/** Once the linked order is answered for: scroll to it once, then drop `order` (and the `store` kept for it) from the address. */
export function useLandOnOrder(id: string, answered: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const scrolled = useRef(false);
  useEffect(() => {
    if (!answered || scrolled.current) return;
    scrolled.current = true;
    markedElement(id)?.scrollIntoView?.({ block: "center" });
    const next = new URLSearchParams(params?.toString() ?? "");
    if (next.has("order")) {
      next.delete("order");
      next.delete("store"); // the link's store was kept for this order (the provider leaves it while order is present)
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname ?? "", { scroll: false });
    }
  }, [answered, id, params, pathname, router]);
}

/**
 * The order the link names, shown MARKED AT THE TOP when neither list holds it (a prepaid refund order, an older order behind Show more, a list that has not loaded the row): read by id (one order,
 * scoped to this store), so the link always lands on the order. While either list is still loading nothing is decided; a read that fails says so with a retry; an order that is gone or not this
 * store's is an ItemGone. ★ONE SCROLL, ONCE THE HELD AND RECENT SECTIONS HAVE BOTH SETTLED (and the one-order read, when it is needed); then `order` leaves the address.
 */
export function LinkedOrder({ id, recent, showHeld, onClear }: { id: string; recent: ReturnType<typeof recentFilter>; showHeld: boolean; onClear: () => void }) {
  const held = useCodOnHold(showHeld);
  const table = useCodOrdersTable(recent);
  const heldRows = showHeld ? (held.data?.rows ?? []) : [];
  const recentRows = table.data?.pages.flatMap((p) => p.rows) ?? [];
  // settled: each section has answered (rows or an error); a section that is not drawn (no recent chip) is settled
  const settled = (!showHeld || !held.isPending) && (!recent || !table.isPending);
  const listed = [...heldRows, ...recentRows].some((r) => r.id === id);
  const needOne = settled && !listed;
  const one = useCodOrder(id, needOne);
  const gone = one.error instanceof ApiError && one.error.status === 404;
  // ★ANSWERED = the order is listed, or the one-order read succeeded, or it said 404. A read that FAILED is not an answer: `order` stays in the address (a refresh asks again) and nothing scrolls until a retry succeeds.
  const answered = settled && (listed || one.isSuccess || (one.isError && gone));
  useLandOnOrder(id, answered);
  if (!needOne) return null;
  return (
    <section aria-label="The order from your link" className="flex flex-col gap-2">
      {one.isPending ? (
        <LoadingState shape="list" label="Loading that order" />
      ) : gone ? (
        <ItemGone title="This order is gone or not this store's" text="It may have been removed, or it belongs to another store." onBack={{ label: "Back to Orders", run: onClear }} />
      ) : one.isError ? (
        <ErrorState what="that order" reason="It could not be read just now. Nothing was changed." onRetry={() => void one.refetch()} />
      ) : (
        <ul className="rounded-lg border bg-card p-4">
          <HeldItem row={one.data.row} />
        </ul>
      )}
    </section>
  );
}

/** One recent order in the table; marked and scrolled into view when `?order=` names it. */
function RecentOrderRow({ r }: { r: CodOrderRow }) {
  const focused = useFocusedOrder(r.id);
  return (
    <TableRow data-order-id={r.id} aria-current={focused ? "true" : undefined} className={focused ? "ring-2 ring-primary/40" : undefined}>
      <TableCell>
        {r.label}{r.customerName ? <span className="text-muted-foreground"> · {r.customerName}</span> : null}
        {r.items && <span className="block text-sm text-muted-foreground">{r.items}</span>}
        {r.holdNote?.state === "held" && <span className="block text-sm text-muted-foreground">{r.holdNote.why}</span>}
        <RowActions row={r} />
      </TableCell>
      <TableCell className="text-right tabular-nums">{orderMoney(r.total)}</TableCell>
      <TableCell>{placedWords(r.placedAt)}</TableCell>
      <TableCell><StatusPill tone={statusTone(r.status)}>{statusWords(r.status)}</StatusPill></TableCell>
    </TableRow>
  );
}

/** One held order: what it is, why it is held, and the buttons the api offers it (the same flags the Shopify app's table uses). */
function HeldItem({ row }: { row: CodOrderRow }) {
  const asked = !!row.request && !!row.conversationId;
  const focused = useFocusedOrder(row.id);
  return (
    <li data-order-id={row.id} aria-current={focused ? "true" : undefined} className={`flex flex-col gap-2 py-3 first:pt-0 last:pb-0${focused ? " rounded-md ring-2 ring-primary/40" : ""}`}>
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{row.label}{row.customerName ? <span className="font-normal text-muted-foreground"> · {row.customerName}</span> : null} · {orderMoney(row.total)}</span>
        {row.items && <span className="text-sm">{row.items}</span>}
        {(row.holdWhy ?? (row.holdNote?.state === "held" ? row.holdNote.why : null)) && <span className="text-sm text-muted-foreground">{row.holdWhy ?? row.holdNote?.why}</span>}
        <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><StatusPill tone={statusTone(row.status)}>{statusWords(row.status)}</StatusPill>{placedWords(row.placedAt)}</span>
      </div>
      <RowActions row={row} chat={asked ? chatHref(row.conversationId as string) : null} />
    </li>
  );
}

/**
 * The buttons of one order and the dialogs behind them. It draws exactly the buttons the api flags for the order (Release hold, Send pay-online link, Cancel), here and in Recent, so nothing held is out of reach; a button the api did not offer is not drawn.
 * Money buttons are for owners and admins and say so instead of hiding.
 */
export function RowActions({ row, chat, merchantId }: { row: CodOrderRow; chat?: string | null; /** The row's own store, when the list covers several. */ merchantId?: string }) {
  const access = useCommerceAccess();
  const release = useCodOrderAction("releaseHold");
  const cancel = useCodOrderAction("cancel");
  const link = useMakePayOnlineLink();
  const { links, keep } = useContext(LinksContext);
  const [confirming, setConfirming] = useState<"release" | "cancel" | "link" | null>(null);
  // the cancel's "Email the shopper" tick: off every time the dialog opens, as the Inbox cancel starts
  const [notify, setNotify] = useState(false);
  const made = links[row.id] ?? null;
  // an order the shopper paid online: the api refunds it to how they paid, and the confirm says so
  const paidOnline = row.status.kind === "confirmed" && row.status.how === "paid_online";
  // an editor may release a hold; money is owner or admin (the api is the authority)
  const moneyLocked = !access.canDecide;
  const releaseLocked = !access.canAct;
  const busy = release.isPending || cancel.isPending || link.isPending;
  const canRelease = row.actions.releaseHold;
  const canLink = row.actions.sendPayOnlineLink;
  const canCancel = row.actions.cancel;
  const hasButtons = canRelease || canLink || canCancel;

  return (
    <>
      {(hasButtons || chat || row.adminUrl) && (
        <div className="flex flex-wrap items-center gap-2">
          {canRelease && <Button size="sm" disabled={releaseLocked || busy} title={releaseLocked ? noEditor : undefined} onClick={() => setConfirming("release")}>Release hold</Button>}
          {chat && <Button asChild size="sm" variant="outline"><Link href={chat}>Open chat</Link></Button>}
          {canLink && <Button size="sm" variant="outline" disabled={moneyLocked || busy} title={moneyLocked ? noAdmin : undefined} onClick={() => setConfirming("link")}>Send pay-online link</Button>}
          {canCancel && <Button size="sm" variant="ghost" disabled={moneyLocked || busy} title={moneyLocked ? noAdmin : undefined} onClick={() => { setNotify(false); setConfirming("cancel"); }}>Cancel order…</Button>}
          {row.adminUrl && <Button asChild size="sm" variant="ghost"><a href={row.adminUrl} target="_blank" rel="noreferrer">Open in your store</a></Button>}
        </div>
      )}
      {hasButtons && (moneyLocked || releaseLocked) && <p className="text-micro text-muted-foreground">{releaseLocked ? noEditor : noAdmin}</p>}
      {made && <MadeLink link={made} />}
      <ConfirmAction
        open={confirming === "release"}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Release this hold?"
        what={`Peakhour stops holding ${row.label}, so it can ship.`}
        where="In your store"
        confirmLabel="Release hold"
        pending={release.isPending}
        onConfirm={() => release.mutate({ id: row.id, merchantId }, { onSettled: () => setConfirming(null) })}
      />
      <ConfirmAction
        open={confirming === "cancel"}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={`Cancel order ${row.label}?`}
        what={`${row.label} is cancelled in your store. The stock goes back on the shelf. ${cancelNotifyLine(notify)}${paidOnline ? " The shopper is refunded to how they paid." : ""}`}
        extra={
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={cancel.isPending} />
            {NOTIFY_CANCEL_LABEL}
          </label>
        }
        where="In your store"
        stops="This can't be undone here."
        confirmLabel="Cancel order"
        cancelLabel="Keep it"
        destructive
        pending={cancel.isPending}
        onConfirm={() => cancel.mutate({ id: row.id, notifyCustomer: notify, merchantId }, { onSettled: () => { setConfirming(null); setNotify(false); } })}
      />
      <ConfirmAction
        open={confirming === "link"}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Make a pay-online link?"
        what={row.payOnlineQuote ? `Peakhour makes a link that gives ${row.payOnlineQuote.pct}% off ${row.label} if the shopper pays online. About ${row.payOnlineQuote.amountDue} ${row.payOnlineQuote.currency} due. You send it to the shopper yourself.` : (row.payOnlineQuoteWhy ?? "Peakhour can't work out what this would cost the shopper right now.")}
        where="Shown here, to copy"
        confirmLabel="Make link"
        pending={link.isPending}
        onConfirm={() => {
          const quote = row.payOnlineQuote;
          if (!quote) return setConfirming(null);
          // mutateAsync, and the page's own state: this row may unmount when the lists refresh
          link.mutateAsync({ id: row.id, pct: quote.pct, merchantId }).then((a) => { if (a.link) keep(row.id, a.link); }).catch(() => undefined).finally(() => setConfirming(null));
        }}
      />
    </>
  );
}

function MadeLink({ link }: { link: NonNullable<CodWriteAnswer["link"]> }) {
  const canCopy = typeof navigator !== "undefined" && !!navigator.clipboard?.writeText;
  return (
    <p role="status" className="text-sm">
      Pay-online link{link.discountPct != null ? ` (${link.discountPct}% off${link.amountDueFormatted ? `, ${link.amountDueFormatted} due` : ""})` : ""}:{" "}
      <a href={link.url} className="break-all underline underline-offset-2" target="_blank" rel="noreferrer">{link.url}</a>{" "}
      {canCopy && (
        <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy. Select the link and copy it."))}>Copy</Button>
      )}
    </p>
  );
}

function Recent({ filter }: { filter: NonNullable<ReturnType<typeof recentFilter>> }) {
  const q = useCodOrdersTable(filter);
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  return (
    <section className="flex flex-col gap-3" aria-label="Recent cash-on-delivery orders">
      <SectionHead title="Recent cash-on-delivery orders" note="Newest first." />
      {q.data ? (
        <>
          {q.isError && <StaleNotice what="recent orders" onRetry={() => void (q.isFetchNextPageError ? q.fetchNextPage() : q.refetch())} />}
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No cash-on-delivery orders yet.</p>
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Placed</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <RecentOrderRow key={r.id} r={r} />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {q.hasNextPage && <div><Button variant="outline" size="sm" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{q.isFetchingNextPage ? "Loading…" : "Show more"}</Button></div>}
        </>
      ) : q.isPending ? (
        <LoadingState shape="table" label="Loading recent orders" />
      ) : (
        <ErrorState what="recent orders" reason="Nothing was changed." onRetry={() => void q.refetch()} />
      )}
    </section>
  );
}

export function CodSettings({ store }: { /** Named when the business has more than one store. */ store?: string } = {}) {
  const q = useCodWritesStatus();
  // ★ONE FORM PER STORE: what was typed for one store is never saved to another
  const { merchantId } = useCodStore();
  // ★THE FORM STAYS MOUNTED once it has data: a failed refresh is a notice above it, and what was typed is not lost
  if (q.data) {
    return (
      <>
        {q.isError && <StaleNotice what="the settings" onRetry={() => void q.refetch()} />}
        {store && <p className="text-sm font-medium">Settings for {store}</p>}
        <SettingsForm key={merchantId ?? ""} status={q.data} />
      </>
    );
  }
  if (q.isPending) return <LoadingState shape="form" label="Loading settings" />;
  return <ErrorState what="the cash-on-delivery settings" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
}

/** One switch row of the settings card: the name, one line under it, the switch. */
function SwitchRow({ id, label, text, checked, onChange, disabled }: { id: string; label: string; text: string; checked: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div className="flex flex-col gap-0.5">
        <Label htmlFor={id} className="font-medium">{label}</Label>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

export function SettingsForm({ status }: { status: CodWritesStatus }) {
  const access = useCommerceAccess();
  const save = useSaveCodSettings();
  // ★ONLY WHAT THE PERSON TOUCHED IS HELD HERE (`edits`); everything else shows the latest status, so a refreshed status flows in on its own and a field nobody touched is never sent from a stale copy
  const [edits, setEdits] = useState<{ ask?: boolean; hold?: boolean; pay?: boolean; cost?: string }>({});
  // what a save answered with: the baseline of the next press until the refreshed status arrives
  const [saved, setSaved] = useState<{ after: CodWritesStatus; value: CodWritesStatus } | null>(null);
  const base = saved && saved.after === status ? saved.value : status;
  const ask = edits.ask ?? base.askToConfirm;
  const hold = edits.hold ?? base.holdRisky ?? true;
  const pay = edits.pay ?? base.offerPayOnline ?? false;
  const cost = edits.cost ?? (base.rtoCostPerParcel == null ? "" : String(base.rtoCostPerParcel));
  const setAsk = (v: boolean) => setEdits((e) => ({ ...e, ask: v }));
  const setHold = (v: boolean) => setEdits((e) => ({ ...e, hold: v }));
  const setPay = (v: boolean) => setEdits((e) => ({ ...e, pay: v }));
  const setCost = (v: string) => setEdits((e) => ({ ...e, cost: v }));
  const [problem, setProblem] = useState<string | null>(null);
  const locked = !access.canDecide;

  const onSave = () => {
    const body: { askToConfirm?: boolean; holdRisky?: boolean; offerPayOnline?: boolean; rtoCostPerParcel?: number | null } = {};
    if (edits.ask !== undefined && edits.ask !== base.askToConfirm) body.askToConfirm = edits.ask;
    // a switch the api's status does not carry (an older api) is not drawn and not sent
    if (edits.hold !== undefined && base.holdRisky !== undefined && edits.hold !== base.holdRisky) body.holdRisky = edits.hold;
    if (edits.pay !== undefined && base.offerPayOnline !== undefined && edits.pay !== base.offerPayOnline) body.offerPayOnline = edits.pay;
    if (edits.cost !== undefined) {
      const parsed = parseReturnCost(edits.cost);
      if (!parsed.ok) return setProblem(parsed.error);
      if (parsed.value !== base.rtoCostPerParcel) body.rtoCostPerParcel = parsed.value;
    }
    if (Object.keys(body).length === 0) return setProblem("Nothing has changed.");
    setProblem(null);
    save.mutate(body, {
      onSuccess: (fresh) => {
        toast.success("Saved.");
        // ★THE FORM SHOWS WHAT WAS SAVED, as the api answered it (it may have rounded the cost): the typed values are dropped
        if (fresh && typeof fresh.askToConfirm === "boolean") {
          setSaved({ after: status, value: fresh });
          setEdits({});
        }
      },
      onError: (e) => setProblem(e.message || "We couldn't save that. Nothing was changed."),
    });
  };

  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card p-4" aria-label="Cash-on-delivery settings">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base font-semibold">Cash-on-delivery settings</h2>
        <p className="text-sm text-muted-foreground">shared with the Shopify app</p>
      </div>
      {status.message && <p className="text-sm text-muted-foreground">{status.message}</p>}
      <div className="flex flex-col divide-y">
        <SwitchRow id="cod-ask" label="Confirm cash-on-delivery orders on WhatsApp" text="Sent within minutes of the order. One reminder if there's no reply." checked={ask} onChange={setAsk} disabled={locked} />
        {status.holdRisky !== undefined && (
          <SwitchRow id="cod-hold" label="Hold risky orders until confirmed" text="New numbers, earlier non-replies or unusually large carts. Other orders ship unless the shopper cancels." checked={hold} onChange={setHold} disabled={locked} />
        )}
        {status.offerPayOnline !== undefined && (
          <SwitchRow
            id="cod-pay"
            label="Offer to pay online instead"
            text={status.payOnlinePct ? `The shopper gets ${status.payOnlinePct}% off if they pay online.` : status.payOnlinePct === 0 ? "Your Deepest discount leaves no room, so no discount is offered." : "The shopper gets a discount if they pay online."}
            checked={pay}
            onChange={setPay}
            disabled={locked}
          />
        )}
      </div>
      <div className="flex max-w-xs flex-col gap-1 pt-2">
        <Label htmlFor="cod-cost">Cost of a returned parcel{status.currency ? ` (${status.currency})` : ""}</Label>
        <Input id="cod-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} disabled={locked} placeholder="Not set" />
        <p className="text-micro text-muted-foreground">Used to work out what stopping a bad order saves you. Leave blank to clear it.</p>
      </div>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button onClick={onSave} disabled={locked || save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
        <p className="text-micro text-muted-foreground">Message fees are billed by Meta to your WhatsApp account. Only an owner or admin can change these.</p>
      </div>
    </section>
  );
}

// the two row renderers, for the page's own test (they need the real marks, not copies)
export { HeldItem as HeldItemForTest, RecentOrderRow as RecentOrderRowForTest };
