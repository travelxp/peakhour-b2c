"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { TrendChart } from "@/components/console/trend-chart";
import { useWindow } from "@/components/console/window-picker";
import { useCartsDetail } from "@/hooks/use-commerce-console";
import { weekLabel, weeksOfCurrency, windowWords, type ReminderRow } from "@/lib/api/commerce-console";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { CartMessagePreview, CartsList } from "@/components/commerce/carts-list";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useSaveWaSettings, useWaOverview } from "@/hooks/use-wa-marketing";
import { CART_INTRO, CART_STOP_NOTE, FEES_NOTE, moneyMinor, readinessCopy, winBackPatch, type WaOverview } from "@/lib/wa-marketing";
import { rateOf } from "@/lib/commerce-console";
import { useLocale } from "@/hooks/use-locale";

const DELAYS = [30, 60, 120, 360, 1440];
const delayLabel = (m: number) => (m === 1440 ? "24 hours" : m % 60 === 0 ? (m === 60 ? "1 hour" : `${m / 60} hours`) : `${m} minutes`);

/**
 * Commerce › Abandoned carts (T3 with a T5 section): what the reminders did in the api's window, then the switch and timing with ONE Save.
 * Turning reminders off asks first. Counts and revenue are the ones the Shopify admin app shows. Loading, a failed read (with Try again,
 * never "nothing happened") and a store that cannot send reminders are three different states.
 */
export function CartsPage() {
  return (
    <CommerceGate name="Abandoned carts">
      <StoreRequired what="Abandoned carts"><CartsBody /></StoreRequired>
    </CommerceGate>
  );
}

function CartsBody() {
  const q = useWaOverview();
  if (q.isPending) return <LoadingState shape="tiles" label="Loading your cart reminders" />;
  if (q.isError || !q.data) return <ErrorState what="your cart reminders" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  if (!q.data.supported) return <p className="text-sm text-muted-foreground">Cart reminders work with Shopify stores. Connect a Shopify store to use them.</p>;
  // Not keyed by the stored settings: a remount after a save would reset the form and lose the "Saved." confirmation.
  return <WinBackView data={q.data} />;
}

export function WinBackView({ data }: { data: WaOverview }) {
  const save = useSaveWaSettings();
  const { formatNumber } = useLocale();
  const c = data.settings.cartRecovery;
  const f = data.settings.frequencyCap;
  const [enabled, setEnabled] = useState(c.enabled);
  const [delay, setDelay] = useState(c.delayMinutes);
  const [second, setSecond] = useState(c.secondReminder);
  const [max, setMax] = useState(String(f.max));
  const [days, setDays] = useState(String(f.perDays));
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);

  const banner = readinessCopy(data.recovery.ready, data.stopped);
  const delays = [...new Set([...DELAYS, delay])].sort((a, b) => a - b);
  const r = data.recovery;

  function commit() {
    const built = winBackPatch(data.settings, { enabled, delayMinutes: delay, secondReminder: second, max, perDays: days });
    if (!built.ok) return setProblem(built.error);
    setProblem(null);
    save.mutate(built.patch);
  }
  // Turning reminders off stops messages to shoppers, so it asks first (rule E4).
  function onSave() {
    if (c.enabled && !enabled) setConfirmOff(true);
    else commit();
  }

  return (
    <div className="flex flex-col gap-4" data-win-back="ready">
      <p className="max-w-prose text-sm text-muted-foreground">{CART_INTRO}</p>
      {banner && (
        <div role="status" data-tone={banner.tone} className="rounded-lg border bg-muted/40 p-4">
          <p className="font-medium">{banner.heading}</p>
          <p className="mt-1 text-sm text-muted-foreground">{banner.body}</p>
        </div>
      )}
      <TileGrid>
        <Tile label="Carts watched" value={String(r.counts.watching)} source={`left with a phone number and consent · last ${r.windowDays} days`} />
        <Tile label="Reminders sent" value={String(r.counts.reminded)} source={`up to ${second ? 2 : 1} per cart`} />
        <Tile label="Carts recovered" value={String(r.counts.recovered)} source={`${rateOf(r.counts.recovered, r.counts.watching)} of carts watched · after a reminder`} />
        <Tile label="Recovered sales" value={r.recoveredRevenue.length === 0 ? "None yet" : r.recoveredRevenue.map((x) => moneyMinor(x.minor, x.currency, formatNumber)).join(" + ")} source="Measured from Shopify's completed checkouts · counted in store sales, not Growth" />
      </TileGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">Recovered sales by week</h2>
          <WeeklyRecovered />
        </section>
        <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">By reminder</h2>
          <ByReminder />
          <span className="text-micro text-muted-foreground">{FEES_NOTE} No Peaks are used.</span>
        </section>
      </div>
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
        <h2 className="font-display text-[0.9375rem] font-semibold">Carts</h2>
        <CartsList />
      </section>
      <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">Reminder settings</h2>
          <StatusPill tone={c.enabled ? "ok" : "med"}>{c.enabled ? "On" : "Off"}</StatusPill>
        </div>
        <div className="flex items-center gap-3">
          <Switch id="wb-enabled" checked={enabled} onCheckedChange={(v) => { save.reset(); setEnabled(v); }} disabled={save.isPending} />
          <Label htmlFor="wb-enabled" className="flex flex-col items-start gap-px">
            <span className="font-semibold">Send cart reminders</span>
            <span className="text-micro font-normal text-muted-foreground">Off until you turn them on. Only to shoppers who agreed to WhatsApp messages.</span>
          </Label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-delay">First reminder</Label>
            <select id="wb-delay" className="block h-9 rounded-md border bg-background px-3 text-sm" value={delay} disabled={save.isPending} onChange={(e) => { save.reset(); setDelay(Number(e.target.value)); }}>
              {delays.map((m) => (
                <option key={m} value={m}>{delayLabel(m)} after the cart is left</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3 self-end">
            <Switch id="wb-second" checked={second} onCheckedChange={(v) => { save.reset(); setSecond(v); }} disabled={save.isPending} />
            <Label htmlFor="wb-second">Second reminder 24 hours later, if the cart is still open</Label>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-max">Most messages one shopper gets</Label>
            <Input id="wb-max" className="w-28" inputMode="numeric" value={max} disabled={save.isPending} onChange={(e) => { save.reset(); setMax(e.target.value); }} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-days">In this many days</Label>
            <Input id="wb-days" className="w-28" inputMode="numeric" value={days} disabled={save.isPending} onChange={(e) => { save.reset(); setDays(e.target.value); }} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold">The message shoppers get</h3>
          <CartMessagePreview />
          <span className="text-micro text-muted-foreground">{CART_STOP_NOTE}</span>
        </div>
        <p className="text-micro text-muted-foreground">This limit counts cart reminders and promo messages together. {FEES_NOTE}</p>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {save.isError && <p role="alert" className="text-sm text-destructive">{save.error instanceof Error ? save.error.message : "We could not save that."} Nothing was changed.</p>}
        {save.isSuccess && !problem && <p role="status" className="text-sm text-muted-foreground">Saved.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onSave} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          <span className="text-micro text-muted-foreground">Turning reminders off asks first.</span>
        </div>
      </section>
      <ConfirmAction
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title="Turn off cart reminders?"
        what="Peakhour stops sending cart reminders to shoppers who left a cart. Reminders already sent are not taken back."
        where="WhatsApp, on your store's number"
        stops="They stay off until you turn them on again here."
        cost="No Peaks are used"
        confirmLabel="Turn off reminders"
        destructive
        pending={save.isPending}
        onConfirm={commit}
      />
      <p className="text-sm">
        Want to send an offer to everyone who opted in?{" "}
        <Link className="underline" href="/dashboard/commerce/promos">Open Promo messages</Link>.
      </p>
    </div>
  );
}

/** Sales recovered per week in the chosen period. One currency is drawn; a second one is named, never added in. */
function WeeklyRecovered() {
  const w = useWindow();
  const q = useCartsDetail(w);
  const { formatNumber } = useLocale();
  if (q.isPending) return <LoadingState shape="list" label="Loading the weekly chart" />;
  if (q.isError || !q.data) return <ErrorState what="the weekly recovered sales" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const { currency, rows, others } = weeksOfCurrency(q.data.weeks);
  if (!currency || rows.length === 0) return <p className="text-sm text-muted-foreground">No cart was recovered in {windowWords(w)}.</p>;
  const fmt = (v: number) => moneyMinor(v, currency, formatNumber);
  const total = rows.reduce((n, r) => n + r.minor, 0);
  return (
    <>
      <TrendChart
        pillar="commerce"
        label="Recovered sales"
        ariaLabel={`Recovered sales by week, ${windowWords(w)}: ${fmt(total)} in total`}
        data={rows.map((r) => ({ date: r.weekStart, value: r.minor }))}
        valueFormatter={fmt}
        height={180}
      />
      <span className="text-micro text-muted-foreground">
        Weeks start on Monday ({weekLabel(rows[0]!.weekStart)} onward) · {windowWords(w)}.{others.length > 0 ? ` Sales in ${others.join(", ")} are not added in.` : ""}
      </span>
    </>
  );
}

/** First and second reminder side by side. "Read" is not counted for a store whose messages carry no read receipt, and shows a dash rather than 0. */
function ByReminder() {
  const w = useWindow();
  const q = useCartsDetail(w);
  const { formatNumber } = useLocale();
  if (q.isPending) return <LoadingState shape="list" label="Loading the reminders" />;
  if (q.isError || !q.data) return <ErrorState what="the results by reminder" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  return (
    <BreakdownTable
      caption={`Results by reminder, ${windowWords(w)}`}
      rowKey={(r: ReminderRow) => String(r.step)}
      rows={q.data.byReminder}
      empty={<p className="text-sm text-muted-foreground">No reminder was sent in {windowWords(w)}.</p>}
      columns={[
        { key: "step", header: "Reminder", render: (r: ReminderRow) => (r.step === 1 ? "First" : "Second") },
        { key: "sent", header: "Sent", numeric: true, render: (r: ReminderRow) => formatNumber(r.sent), sortValue: (r: ReminderRow) => r.sent },
        { key: "read", header: "Read", numeric: true, render: (r: ReminderRow) => (r.read === null ? "—" : formatNumber(r.read)), sortValue: (r: ReminderRow) => r.read ?? -1 },
        { key: "back", header: "Carts back", numeric: true, render: (r: ReminderRow) => formatNumber(r.cartsBack), sortValue: (r: ReminderRow) => r.cartsBack },
        { key: "sales", header: "Sales", numeric: true, render: (r: ReminderRow) => (r.salesByCurrency.length === 0 ? "None yet" : r.salesByCurrency.map((x) => moneyMinor(x.minor, x.currency, formatNumber)).join(" + ")) },
      ]}
    />
  );
}
