"use client";

import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useCodOnHold, useCodOrderAction, useCodOrdersPage, useCodOrdersTable, useCodWritesStatus, useMakePayOnlineLink, useSaveCodSettings } from "@/hooks/use-commerce-cod-orders";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { orderMoney, pageRefusal, parseReturnCost, recentFilter, statusWords, type CodOrderRow, type CodOrdersPage as PageData, type CodWriteAnswer, type CodWritesStatus } from "@/lib/api/commerce-cod-orders";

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
function StaleNotice({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <p role="status" className="text-micro text-muted-foreground" data-slot="stale-notice">
      {"Couldn't refresh "}{what} just now, so this may be out of date.{" "}
      <button type="button" className="underline underline-offset-2" onClick={onRetry}>Try again</button>
    </p>
  );
}

function Body() {
  const page = useCodOrdersPage(30);
  if (page.data) return <Loaded data={page.data} stale={page.isError ? () => void page.refetch() : null} />;
  if (page.isPending) return <LoadingState shape="tiles" label="Loading your orders" />;
  const refusal = pageRefusal(page.error);
  if (refusal) {
    return <EmptyState title={refusal.title} text={refusal.text} action={refusal.connect ? <Button asChild size="sm"><Link href="/dashboard/integrations">Connect a store</Link></Button> : undefined} />;
  }
  return <ErrorState what="your orders" reason="Nothing was changed." onRetry={() => void page.refetch()} />;
}

/** The pay-online links made this visit, by order. ★HELD HERE, not in the row: a press refreshes the lists and the row may unmount, and the link is shown once and never stored. */
const LinksContext = createContext<{ links: Record<string, NonNullable<CodWriteAnswer["link"]>>; keep: (id: string, l: NonNullable<CodWriteAnswer["link"]>) => void }>({ links: {}, keep: () => {} });

function Loaded({ data, stale }: { data: PageData; stale: (() => void) | null }) {
  const [links, setLinks] = useState<Record<string, NonNullable<CodWriteAnswer["link"]>>>({});
  if (!data.connected) {
    return <EmptyState title="Your store isn't connected" text="Connect a Shopify store to this business to see its cash-on-delivery orders." action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect a store</Link></Button>} />;
  }
  const recent = recentFilter(data.table?.filters ?? []);
  return (
    <LinksContext.Provider value={{ links, keep: (id, l) => setLinks((p) => ({ ...p, [id]: l })) }}>
      <div className="flex flex-col gap-6" data-cod-orders="ready">
        {stale && <StaleNotice what="your orders" onRetry={stale} />}
        {data.whatsapp?.state === "not_connected" && (
          <EmptyState
            title="WhatsApp isn't connected"
            text="Peakhour asks shoppers on WhatsApp to confirm cash-on-delivery orders. Until WhatsApp is connected it can't ask, so the orders below are only listed."
            action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect WhatsApp</Link></Button>}
          />
        )}
        <Tiles report={data.report} />
        {data.whatsapp?.state !== "not_connected" && <OnHold />}
        {recent && <Recent filter={recent} />}
        <Settings />
      </div>
    </LinksContext.Provider>
  );
}

function Tiles({ report }: { report: PageData["report"] }) {
  const na = "Couldn't be read just now";
  const source = report ? `Last ${report.days} days` : undefined;
  return (
    <TileGrid>
      <Tile label="Cash-on-delivery orders" value={report ? report.received : undefined} na={report ? undefined : na} source={source} />
      <Tile label="Confirmed" value={report ? report.confirmed : undefined} na={report ? undefined : na} source={source} />
      <Tile label="Cancelled before shipping" value={report ? report.cancelled.total : undefined} na={report ? undefined : na} source={source} />
      <Tile label="Switched to paying online" value={report?.prepaid ? report.prepaid.orders : undefined} na={report?.prepaid ? undefined : report ? "Not measured for this store" : na} source={source} />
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

function OnHold() {
  const q = useCodOnHold();
  return (
    <section className="flex flex-col gap-3" aria-label="On hold">
      <SectionHead title="On hold" note="Orders the shopper declined. Peakhour is holding them so they don't ship." />
      {q.data ? (
        <>
          {q.isError && <StaleNotice what="held orders" onRetry={() => void q.refetch()} />}
          {q.data.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is on hold.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {q.data.rows.map((r) => <OrderItem key={r.id} row={r} />)}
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

/** One order, with the buttons the api offers it (the same flags the Shopify app's table uses). Used by On hold and Recent. */
function OrderItem({ row }: { row: CodOrderRow }) {
  const access = useCommerceAccess();
  const release = useCodOrderAction("releaseHold");
  const cancel = useCodOrderAction("cancel");
  const link = useMakePayOnlineLink();
  const { links, keep } = useContext(LinksContext);
  const [confirming, setConfirming] = useState<"release" | "cancel" | "link" | null>(null);
  const made = links[row.id] ?? null;
  // an editor may release a hold; money is owner or admin (the api is the authority)
  const moneyLocked = !access.canDecide;
  const releaseLocked = !access.canAct;
  const busy = release.isPending || cancel.isPending || link.isPending;
  const hasButtons = row.actions.releaseHold || row.actions.sendPayOnlineLink || row.actions.cancel;

  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-medium">{row.label}{row.customerName ? <span className="font-normal text-muted-foreground"> · {row.customerName}</span> : null}</span>
          <span className="text-sm text-muted-foreground">
            {orderMoney(row.total)}{row.placedAt ? ` · ${new Date(row.placedAt).toLocaleDateString()}` : ""}{row.holdNote && row.holdNote.state === "held" ? ` · ${row.holdNote.why}` : ""}
          </span>
        </div>
        <StatusPill tone={row.status.kind === "on_hold" ? "high" : "med"}>{statusWords(row.status)}</StatusPill>
      </div>
      {hasButtons && (
        <div className="flex flex-wrap items-center gap-2">
          {row.actions.releaseHold && <Button size="sm" variant="outline" disabled={releaseLocked || busy} title={releaseLocked ? noEditor : undefined} onClick={() => setConfirming("release")}>Release hold</Button>}
          {row.actions.sendPayOnlineLink && <Button size="sm" variant="outline" disabled={moneyLocked || busy} title={moneyLocked ? noAdmin : undefined} onClick={() => setConfirming("link")}>Send pay-online link</Button>}
          {row.actions.cancel && <Button size="sm" variant="outline" disabled={moneyLocked || busy} title={moneyLocked ? noAdmin : undefined} onClick={() => setConfirming("cancel")}>Cancel order</Button>}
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
        onConfirm={() => release.mutate({ id: row.id }, { onSettled: () => setConfirming(null) })}
      />
      <ConfirmAction
        open={confirming === "cancel"}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Cancel this order?"
        what={`${row.label} is cancelled in your store. The stock goes back on the shelf and your shopper isn't emailed.`}
        where="In your store"
        stops="This can't be undone."
        confirmLabel="Cancel order"
        destructive
        pending={cancel.isPending}
        onConfirm={() => cancel.mutate({ id: row.id }, { onSettled: () => setConfirming(null) })}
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
          link.mutateAsync({ id: row.id, pct: quote.pct }).then((a) => { if (a.link) keep(row.id, a.link); }).catch(() => undefined).finally(() => setConfirming(null));
        }}
      />
    </li>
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
      <SectionHead title="Recent cash-on-delivery orders" />
      {q.data ? (
        <>
          {q.isError && <StaleNotice what="recent orders" onRetry={() => void (q.isFetchNextPageError ? q.fetchNextPage() : q.refetch())} />}
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No cash-on-delivery orders yet.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {rows.map((r) => <OrderItem key={r.id} row={r} />)}
            </ul>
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

function Settings() {
  const q = useCodWritesStatus();
  // ★THE FORM STAYS MOUNTED once it has data: a failed refresh is a notice above it, and what was typed is not lost
  if (q.data) {
    return (
      <>
        {q.isError && <StaleNotice what="the settings" onRetry={() => void q.refetch()} />}
        <SettingsForm status={q.data} />
      </>
    );
  }
  if (q.isPending) return <LoadingState shape="form" label="Loading settings" />;
  return <ErrorState what="the cash-on-delivery settings" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
}

export function SettingsForm({ status }: { status: CodWritesStatus }) {
  const access = useCommerceAccess();
  const save = useSaveCodSettings();
  const [ask, setAsk] = useState(status.askToConfirm);
  const [cost, setCost] = useState(status.rtoCostPerParcel == null ? "" : String(status.rtoCostPerParcel));
  const [problem, setProblem] = useState<string | null>(null);
  const locked = !access.canDecide;

  const onSave = () => {
    const parsed = parseReturnCost(cost);
    if (!parsed.ok) return setProblem(parsed.error);
    // ★ONLY WHAT CHANGED is sent: saving one setting never rewrites the other from a stale copy
    const body: { askToConfirm?: boolean; rtoCostPerParcel?: number | null } = {};
    if (ask !== status.askToConfirm) body.askToConfirm = ask;
    if (parsed.value !== status.rtoCostPerParcel) body.rtoCostPerParcel = parsed.value;
    if (Object.keys(body).length === 0) return setProblem("Nothing has changed.");
    setProblem(null);
    save.mutate(body, { onSuccess: () => toast.success("Saved."), onError: (e) => setProblem(e.message || "We couldn't save that. Nothing was changed.") });
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Cash-on-delivery settings">
      <SectionHead title="Cash-on-delivery settings" note="The same settings as the Shopify app." />
      {status.message && <p className="text-sm text-muted-foreground">{status.message}</p>}
      <div className="flex items-center gap-3">
        <Switch id="cod-ask" checked={ask} onCheckedChange={setAsk} disabled={locked} />
        <Label htmlFor="cod-ask">Ask shoppers to confirm new cash-on-delivery orders on WhatsApp</Label>
      </div>
      <div className="flex max-w-xs flex-col gap-1">
        <Label htmlFor="cod-cost">Cost of a returned parcel{status.currency ? ` (${status.currency})` : ""}</Label>
        <Input id="cod-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} disabled={locked} placeholder="Not set" />
        <p className="text-micro text-muted-foreground">Used to work out what stopping a bad order saves you. Leave blank to clear it.</p>
      </div>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      {locked && <p className="text-micro text-muted-foreground">{noAdmin}</p>}
      <div><Button onClick={onSave} disabled={locked || save.isPending}>{save.isPending ? "Saving…" : "Save settings"}</Button></div>
    </section>
  );
}
