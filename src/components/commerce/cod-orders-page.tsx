"use client";

import Link from "next/link";
import { useState } from "react";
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
import { useCodOrderAction, useCodOrdersPage, useCodOrdersTable, useCodWritesStatus, useMakePayOnlineLink, useSaveCodSettings } from "@/hooks/use-commerce-cod-orders";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { holdFilter, orderMoney, parseReturnCost, recentFilter, statusWords, type CodOrderRow, type CodOrdersPage as PageData, type CodWriteAnswer, type CodWritesStatus } from "@/lib/api/commerce-cod-orders";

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

function Body() {
  const page = useCodOrdersPage(28);
  if (page.isPending) return <LoadingState shape="tiles" label="Loading your orders" />;
  if (page.isError || !page.data) return <ErrorState what="your orders" reason="Nothing was changed." onRetry={() => void page.refetch()} />;
  return <Loaded data={page.data} />;
}

function Loaded({ data }: { data: PageData }) {
  const filters = data.table?.filters ?? [];
  const hold = holdFilter(filters);
  const recent = recentFilter(filters);
  return (
    <div className="flex flex-col gap-6" data-cod-orders="ready">
      {data.whatsapp?.state === "not_connected" && (
        <EmptyState
          title="WhatsApp isn't connected"
          text="Peakhour asks shoppers on WhatsApp to confirm cash-on-delivery orders. Until WhatsApp is connected it can't ask, so the orders below are only listed."
          action={<Button asChild size="sm"><Link href="/dashboard/integrations">Connect WhatsApp</Link></Button>}
        />
      )}
      <Tiles report={data.report} />
      {hold && <OnHold filter={hold} />}
      {recent && <Recent filter={recent} />}
      <Settings />
    </div>
  );
}

function Tiles({ report }: { report: PageData["report"] }) {
  const na = "Couldn't be read just now";
  return (
    <TileGrid>
      <Tile label="Cash-on-delivery orders" value={report ? report.received : undefined} na={report ? undefined : na} source="Last 28 days" />
      <Tile label="Confirmed" value={report ? report.confirmed : undefined} na={report ? undefined : na} source="Last 28 days" />
      <Tile label="Cancelled before shipping" value={report ? report.cancelled.total : undefined} na={report ? undefined : na} source="Last 28 days" />
      <Tile label="Switched to paying online" value={report?.prepaid ? report.prepaid.orders : undefined} na={report?.prepaid ? undefined : report ? "Not measured for this store" : na} source="Last 28 days" />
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

function OnHold({ filter }: { filter: NonNullable<ReturnType<typeof holdFilter>> }) {
  const q = useCodOrdersTable(filter);
  return (
    <section className="flex flex-col gap-3" aria-label="On hold">
      <SectionHead title="On hold" note="Orders the shopper declined. Peakhour is holding them so they don't ship." />
      {q.isPending ? (
        <LoadingState shape="list" label="Loading held orders" />
      ) : q.isError || !q.data ? (
        <ErrorState what="held orders" reason="Nothing was changed." onRetry={() => void q.refetch()} />
      ) : q.data.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing is on hold.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {q.data.rows.map((r) => (
            <HeldRow key={r.id} row={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

const noAdmin = "Only an owner or admin can do this.";

function HeldRow({ row }: { row: CodOrderRow }) {
  const access = useCommerceAccess();
  const release = useCodOrderAction("releaseHold");
  const cancel = useCodOrderAction("cancel");
  const link = useMakePayOnlineLink();
  const [confirming, setConfirming] = useState<"release" | "cancel" | "link" | null>(null);
  const [made, setMade] = useState<CodWriteAnswer["link"] | null>(null);
  const locked = !access.canDecide;
  const busy = release.isPending || cancel.isPending || link.isPending;

  const said = (a: CodWriteAnswer) => (a.ok ? toast.success(a.message) : toast.error(a.message));
  const failed = () => toast.error("We couldn't do that just now. Nothing was changed.");

  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-medium">{row.label}{row.customerName ? <span className="font-normal text-muted-foreground"> · {row.customerName}</span> : null}</span>
          <span className="text-sm text-muted-foreground">{orderMoney(row.total)}{row.holdNote ? ` · ${row.holdNote.why}` : ""}</span>
        </div>
        <StatusPill tone={row.status.kind === "on_hold" ? "high" : "med"}>{statusWords(row.status)}</StatusPill>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {row.actions.releaseHold && <Button size="sm" variant="outline" disabled={locked || busy} title={locked ? noAdmin : undefined} onClick={() => setConfirming("release")}>Release hold</Button>}
        {row.actions.sendPayOnlineLink && <Button size="sm" variant="outline" disabled={locked || busy} title={locked ? noAdmin : undefined} onClick={() => setConfirming("link")}>Send pay-online link</Button>}
        {row.actions.cancel && <Button size="sm" variant="outline" disabled={locked || busy} title={locked ? noAdmin : undefined} onClick={() => setConfirming("cancel")}>Cancel order</Button>}
        {row.adminUrl && <Button asChild size="sm" variant="ghost"><a href={row.adminUrl} target="_blank" rel="noreferrer">Open in your store</a></Button>}
      </div>
      {locked && <p className="text-micro text-muted-foreground">{noAdmin}</p>}
      {made && (
        <p role="status" className="text-sm">
          Pay-online link{made.discountPct != null ? ` (${made.discountPct}% off${made.amountDueFormatted ? `, ${made.amountDueFormatted} due` : ""})` : ""}:{" "}
          <a href={made.url} className="break-all underline underline-offset-2" target="_blank" rel="noreferrer">{made.url}</a>{" "}
          <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(made.url).then(() => toast.success("Link copied"))}>Copy</Button>
        </p>
      )}
      <ConfirmAction
        open={confirming === "release"}
        onOpenChange={(o) => !o && setConfirming(null)}
        title="Release this hold?"
        what={`Peakhour stops holding ${row.label}, so it can ship.`}
        where="In your store"
        confirmLabel="Release hold"
        pending={release.isPending}
        onConfirm={() => release.mutate({ id: row.id }, { onSuccess: (a) => { said(a); setConfirming(null); }, onError: failed })}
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
        onConfirm={() => cancel.mutate({ id: row.id }, { onSuccess: (a) => { said(a); setConfirming(null); }, onError: failed })}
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
          if (!row.payOnlineQuote) return setConfirming(null);
          link.mutate({ id: row.id, pct: row.payOnlineQuote.pct }, { onSuccess: (a) => { said(a); if (a.link) setMade(a.link); setConfirming(null); }, onError: failed });
        }}
      />
    </li>
  );
}

function Recent({ filter }: { filter: NonNullable<ReturnType<typeof recentFilter>> }) {
  const q = useCodOrdersTable(filter);
  return (
    <section className="flex flex-col gap-3" aria-label="Recent cash-on-delivery orders">
      <SectionHead title="Recent cash-on-delivery orders" />
      {q.isPending ? (
        <LoadingState shape="table" label="Loading recent orders" />
      ) : q.isError || !q.data ? (
        <ErrorState what="recent orders" reason="Nothing was changed." onRetry={() => void q.refetch()} />
      ) : q.data.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No cash-on-delivery orders yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr><th className="p-2 font-medium">Order</th><th className="p-2 font-medium">Shopper</th><th className="p-2 font-medium">Total</th><th className="p-2 font-medium">Placed</th><th className="p-2 font-medium">Status</th></tr>
            </thead>
            <tbody>
              {q.data.rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2">{r.adminUrl ? <a href={r.adminUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">{r.label}</a> : r.label}</td>
                  <td className="p-2">{r.customerName ?? "-"}</td>
                  <td className="p-2 tabular-nums">{orderMoney(r.total)}</td>
                  <td className="p-2">{r.placedAt ? new Date(r.placedAt).toLocaleDateString() : "-"}</td>
                  <td className="p-2">{statusWords(r.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Settings() {
  const q = useCodWritesStatus();
  if (q.isPending) return <LoadingState shape="form" label="Loading settings" />;
  if (q.isError || !q.data) return <ErrorState what="the cash-on-delivery settings" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  return <SettingsForm status={q.data} />;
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
    setProblem(null);
    save.mutate({ askToConfirm: ask, rtoCostPerParcel: parsed.value }, { onSuccess: () => toast.success("Saved."), onError: (e) => setProblem(e.message || "We couldn't save that. Nothing was changed.") });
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
