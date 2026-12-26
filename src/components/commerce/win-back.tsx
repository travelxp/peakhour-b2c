"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { TrendChart } from "@/components/console/trend-chart";
import { useBusinessDay, useWindow, WindowPicker } from "@/components/console/window-picker";
import { PickZonePrompt, useBusinessZoneState } from "@/providers/business-zone-provider";
import { useCartsDetail } from "@/hooks/use-commerce-console";
import { cartsReadOf, cartWeekPoints, tileDeltaOf, weeksOfCurrency, windowWords, type CartsRead, type ReminderRow } from "@/lib/api/commerce-console";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid, type TileDelta } from "@/components/console/tile";
import { CartMessagePreview, CartsList } from "@/components/commerce/carts-list";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { AllCartsCard } from "@/components/commerce/carts-all";
import { useAllCarts } from "@/hooks/use-carts-all";
import { StoreRequired } from "@/components/commerce/store-required";
import { useCartOptions, useSaveWaSettings, useWaFunnel, useWaOverview } from "@/hooks/use-wa-marketing";
import { DEFAULT_CART_HOURS, FEES_NOTE, cartHoursOf, delayLabel, feesLine, hourWords, moneyMinor, quietHoursWords, readRateWords, readinessCopy, reminderLabel, safeZone, winBackPatch, type WaOverview } from "@/lib/wa-marketing";
import { useLocale } from "@/hooks/use-locale";
import { FunnelCard, FunnelTiles, LastTestUnread, StaleBanner, TestSender, lastTestWords } from "@/components/commerce/carts-ac-parts";
import { isAbsentRead, funnelDays, funnelWindowLine, buttonRowWords, setupBannerSentence, setupRowWords, setupSteps, setupSummary, type CartStatusExtras } from "@/lib/carts-ac";

const DELAYS = [30, 60, 120, 360, 1440];
/** Quiet hours start (the hour reminders stop) and end (the hour they start again): the choices. The api accepts any whole hours from 8 am to 10 pm with 2 open; a saved value outside these is kept in the list. */
const STOP_HOURS = [17, 18, 19, 20, 21, 22];
const START_HOURS = [8, 9, 10, 11, 12];
const withCurrent = (list: number[], v: number) => [...new Set([...list, v])].sort((a, b) => a - b);

/** The longest period the list answers for (the api keeps erasure records just past it). */
const LIST_DAYS = 366;

/** ★THE BUSINESS'S DAYS, never UTC's: cut on UTC, today's carts were missing until 05:30 in India. Nothing is read while the zone is not known (`zone` null). */
function useCartsWindow() {
  // ★THE ORDERS PAGE'S RESOLUTION (`useWhenZoneState`), as the dashboard's provider holds it: the two Commerce pages cut the same days
  const zone = useBusinessZoneState();
  return { zone, w: useWindow(zone?.zone ?? null) };
}

function useCartsRead() {
  const { zone, w } = useCartsWindow();
  return { w, q: useCartsDetail(w, zone?.zone ?? null) };
}

/** Why the days cannot be cut yet: still reading the zone, could not read it, or none is set. */
function ZoneWait({ zone }: { zone: ReturnType<typeof useBusinessZoneState> }) {
  if (zone?.status === "error") return <ErrorState what="your business time zone" reason="Carts are listed by your business's days, so none are shown yet." onRetry={zone.retry} />;
  if (zone?.unset) return <PickZonePrompt />;
  return <LoadingState shape="list" label="Reading your business time zone" />;
}

/** The page's picker: the business's days, and never a period the list would refuse. None until the zone is known. */
export function CartsWindowPicker() {
  const state = useBusinessZoneState();
  return state?.zone ? <ZonedPicker zone={state.zone} /> : null;
}

function ZonedPicker({ zone }: { zone: string }) {
  // the business's today, which moves on while the page is open
  const today = useBusinessDay(zone);
  // two days inside the limit: the oldest day starts at its midnight, up to a day (and a clock change) before this time of day
  const minDate = new Date(Date.parse(`${today}T12:00:00.000Z`) - (LIST_DAYS - 2) * 86_400_000).toISOString().slice(0, 10);
  return <WindowPicker timeZone={zone} noFuture minDate={minDate} maxDays={LIST_DAYS} />;
}

/**
 * Commerce › Abandoned carts (T3 with a T5 section): what the reminders did in the page's window (the four tiles against the window before, sales won back by week, the two reminders side by side, what changed, the carts), then the
 * switch, timing, quiet hours and the second reminder's offer with ONE Save. Turning reminders off asks first. Loading, a failed read (with Try again, never "nothing happened") and a store that cannot send reminders are three different states.
 */
export function CartsPage() {
  return (
    <CommerceGate name="Abandoned carts">
      <StoreRequired what="Abandoned carts"><CartsBody /></StoreRequired>
    </CommerceGate>
  );
}

function CartsBody() {
  // ★ the funnel follows the page's window picker (coordinator 2026-12-23): the api answers for 7, 14, 30, 60 or 90 days (the nearest to a custom range)
  const q = useWaOverview();
  if (q.isPending) return <LoadingState shape="tiles" label="Loading your cart reminders" />;
  // ★ error only when there is nothing to show (round 5): a failed background read keeps the page and the unsaved settings on it
  if (!q.data) return <ErrorState what="your cart reminders" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  // the active store takes no reminders (WooCommerce), but the business's carts are still listed
  if (!q.data.supported) return <ListOnly />;
  // Not keyed by the stored settings: a remount after a save would reset the form and lose the "Saved." confirmation.
  return (
    <>
      {q.isError && <StaleBanner onRetry={() => void q.refetch()} />}
      <WinBackView data={q.data} onRetry={() => void q.refetch()} />
    </>
  );
}

/** The list alone, for an active store that takes no reminders: the api lists the business's Shopify store, or says what it has. An api without the list keeps the old line. */
function ListOnly() {
  const { zone, w } = useCartsWindow();
  const all = useAllCarts({ from: w.from, to: w.to });
  const absent = !all.data && all.isError && isAbsentRead(all.error as { status?: number; code?: string; message?: string });
  // ★"Connect a store" only when we KNOW there is none: the list said so, or there is no list to ask. Loading and a failed read say neither.
  const noStore = absent || all.data?.pages[0]?.support === "no_store";
  const hasShopify = all.data?.pages[0]?.support === "listed";
  return (
    <div className="flex flex-col gap-4">
      {!zone?.zone ? <ZoneWait zone={zone} /> : !absent && <AllCartsCard q={all} window={w} />}
      <p className="text-sm text-muted-foreground">Cart reminders work with Shopify stores.{hasShopify ? " Switch to your Shopify store to set them up." : noStore ? " Connect a Shopify store to use them." : ""}</p>
    </div>
  );
}

export function WinBackView({ data, onRetry }: { data: WaOverview; onRetry?: () => void }) {
  const save = useSaveWaSettings();
  const options = useCartOptions();
  const { formatDate, formatDateTime } = useLocale();
  const { zone, w } = useCartsWindow();
  // the funnel is its own read, so a window change never resets this form (review round 2)
  const funnelQ = useWaFunnel(funnelDays(w.days));
  const retry = () => {
    onRetry?.();
    void funnelQ.refetch?.();
  };
  const c = data.settings.cartRecovery;
  const f = data.settings.frequencyCap;
  const [enabled, setEnabled] = useState(c.enabled);
  const [delay, setDelay] = useState(c.delayMinutes);
  const [second, setSecond] = useState(c.secondReminder);
  const [max, setMax] = useState(String(f.max));
  const [days, setDays] = useState(String(f.perDays));
  // null = no quiet hours set (reminders go out at any hour); nothing about them is sent until the merchant sets some
  const [hours, setHours] = useState<{ startHour: number; endHour: number } | null>(cartHoursOf(c));
  const [offerId, setOfferId] = useState(c.secondOfferCampaignId ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  // every abandoned checkout with its contact details; ★an api without the route (404) keeps the old Carts card, never an empty list
  const all = useAllCarts({ from: w.from, to: w.to });
  const noAllCarts = !all.data && all.isError && isAbsentRead(all.error as { status?: number; code?: string; message?: string });

  const banner = readinessCopy(data.recovery.ready, data.stopped);
  // ★ the funnel for the page's window: a failed funnel read is null (said in words, never zeros); until it answers, the status's own funnel (the api's default window, labelled with its own window) stands in
  const funnel = funnelQ.isError ? null : funnelQ.data ? funnelQ.data.recovery.funnel : data.recovery.funnel;
  const extras: CartStatusExtras = { ...data.recovery, funnel };
  const steps = setupSteps({ ready: data.recovery.ready, shopifyOptIn: extras.shopifyOptIn, test: extras.test, failed: extras.failed });
  const summary = setupSummary(steps);
  const button = extras.cartButton;
  const delays = withCurrent(DELAYS, delay);

  function commit() {
    const built = winBackPatch(data.settings, { enabled, delayMinutes: delay, secondReminder: second, max, perDays: days, hours, offerId });
    if (!built.ok) return setProblem(built.error);
    setProblem(null);
    save.mutate(built.patch);
  }
  // Turning reminders off stops messages to shoppers, so it asks first (rule E4).
  function onSave() {
    if (c.enabled && !enabled) setConfirmOff(true);
    else commit();
  }
  const touch = () => save.reset();
  const offers = options.data?.offers ?? [];
  const chosen = offers.find((o) => o.campaignId === offerId);
  const selected = options.data?.selected ?? null;
  // A saved offer is always an option, in every read state, so the select never says "No offer" while the old offer is still saved and sent. Its name and "(not running)" come only from the api's answer about that same offer; loading, a failed read, or a different campaign leaves a plain "Saved offer".
  const known = options.data && offerId !== "" && !chosen && selected?.campaignId === offerId ? selected : null;
  const keptOffer = known && !known.ok ? known : null;
  const savedLabel = known ? `${known.title ?? "Saved offer"}${known.depthPercent != null ? `, ${known.depthPercent}% off` : ""}${known.ok ? "" : " (not running)"}` : "Saved offer";

  return (
    <div className="flex flex-col gap-4" data-win-back="ready">
      {banner && (
        <div role="status" data-tone={banner.tone} className="rounded-lg border bg-muted/40 p-4">
          <p className="font-medium">{banner.heading}</p>
          <p className="mt-1 text-sm text-muted-foreground">{banner.body}</p>
          {banner.retry && <Button type="button" variant="outline" size="sm" className="mt-2" onClick={retry}>Try again</Button>}
        </div>
      )}
      {zone?.zone ? <CartTiles extras={extras} remindersOn={c.enabled} second={c.secondReminder} /> : <ZoneWait zone={zone} />}
      {steps.length > 0 && !summary.complete && (
        <div role="status" data-setup-banner className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-4 text-sm">
          <span><b>Setup: {summary.done} of {summary.total} done.</b> {setupBannerSentence(steps, extras.shopifyConsentField)}</span>
          <Button asChild size="sm" variant="outline"><Link href="/dashboard/commerce/carts/setup">Finish setup</Link></Button>
        </div>
      )}
      {zone?.zone && !noAllCarts && <AllCartsCard q={all} window={w} />}
      <FunnelCard extras={extras} remindersOn={c.enabled} onRetry={retry} />
      {zone?.zone && <>
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
        <WeeklyRecovered />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">By reminder</h2>
          <ByReminder />
        </section>
        <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">What changed</h2>
          <WhatChanged />
        </section>
      </div>
      {noAllCarts && (
        <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-[0.9375rem] font-semibold">Carts</h2>
            <CartsCount />
          </div>
          <CartsList delayMinutes={c.delayMinutes} window={{ from: w.from, to: w.to }} />
        </section>
      )}
      </>}
      <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">Reminder settings</h2>
          <StatusPill tone={c.enabled ? "ok" : "med"}>{c.enabled ? "On" : "Off"}</StatusPill>
        </div>
        <div className="flex items-center gap-3">
          <Switch id="wb-enabled" checked={enabled} onCheckedChange={(v) => { touch(); setEnabled(v); }} disabled={save.isPending} />
          <Label htmlFor="wb-enabled" className="flex flex-col items-start gap-px">
            <span className="font-semibold">Send cart reminders</span>
            <span className="text-micro font-normal text-muted-foreground">
              {c.enabled && c.enabledAt ? `On since ${formatDate(c.enabledAt, { day: "numeric", month: "short", ...(safeZone(options.data?.zone) ? { timeZone: options.data?.zone ?? undefined } : {}) })}. ` : c.enabled ? "On. " : "Off until you turn them on. "}
              Only to shoppers who agreed to WhatsApp messages at checkout.
            </span>
          </Label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-delay">First reminder</Label>
            <select id="wb-delay" className="block h-9 rounded-md border bg-background px-3 text-sm" value={delay} disabled={save.isPending} onChange={(e) => { touch(); setDelay(Number(e.target.value)); }}>
              {delays.map((m) => (
                <option key={m} value={m}>{delayLabel(m)} after the cart is left</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3 self-end">
            <Switch id="wb-second" checked={second} onCheckedChange={(v) => { touch(); setSecond(v); }} disabled={save.isPending} />
            <Label htmlFor="wb-second">Second reminder 24 hours later, if no order</Label>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-offer">Offer in the second reminder</Label>
            <select id="wb-offer" className="block h-9 rounded-md border bg-background px-3 text-sm" value={offerId} disabled={save.isPending || !second || options.isPending || options.isError} onChange={(e) => { touch(); setOfferId(e.target.value); }}>
              <option value="">No offer</option>
              {offerId !== "" && !chosen && <option value={offerId}>{savedLabel}</option>}
              {offers.map((o) => (
                <option key={o.campaignId} value={o.campaignId} disabled={!o.allowed}>{o.title}, {o.depthPercent}% off{o.allowed ? "" : " (not available)"}</option>
              ))}
            </select>
            <span className="text-micro text-muted-foreground" data-offer-note>
              {options.isError ? (
                <>We could not read your offers. <button type="button" className="underline" onClick={() => void options.refetch()}>Try again</button></>
              ) : !second ? (
                "Turn on the second reminder to add an offer."
              ) : keptOffer ? (
                <>{selected?.why ?? "This offer is not running, so the second reminder goes without it."} Pick another or choose No offer.</>
              ) : chosen && !chosen.allowed ? (
                chosen.why
              ) : offers.length === 0 && !options.isPending ? (
                <>You have no running offer with a WhatsApp code. Make one in <Link className="underline" href="/dashboard/commerce/offers">Offers</Link>. The reminder goes without one.</>
              ) : (
                <>Only your own running offers, made with your margin limits. The code goes in the reminder&apos;s link. Stays within your limits in <Link className="underline" href="/dashboard/settings/autonomy">Settings › Autonomy</Link>.</>
              )}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-quiet-from">Quiet hours</Label>
            {hours ? (
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                <span>No messages</span>
                <select id="wb-quiet-from" aria-label="Quiet hours start" className="block h-9 rounded-md border bg-background px-2 text-sm" value={hours.endHour} disabled={save.isPending} onChange={(e) => { touch(); setHours({ ...hours, endHour: Number(e.target.value) }); }}>
                  {withCurrent(STOP_HOURS, hours.endHour).map((h) => (
                    <option key={h} value={h}>{hourWords(h)}</option>
                  ))}
                </select>
                <span aria-hidden>–</span>
                <select aria-label="Quiet hours end" className="block h-9 rounded-md border bg-background px-2 text-sm" value={hours.startHour} disabled={save.isPending} onChange={(e) => { touch(); setHours({ ...hours, startHour: Number(e.target.value) }); }}>
                  {withCurrent(START_HOURS, hours.startHour).map((h) => (
                    <option key={h} value={h}>{hourWords(h)}</option>
                  ))}
                </select>
                <Button type="button" variant="outline" size="sm" disabled={save.isPending} onClick={() => { touch(); setHours(null); }}>Turn off quiet hours</Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span data-quiet-none>No quiet hours set</span>
                <Button type="button" variant="outline" size="sm" disabled={save.isPending} onClick={() => { touch(); setHours({ ...DEFAULT_CART_HOURS }); }}>Set quiet hours</Button>
              </div>
            )}
            <span className="text-micro text-muted-foreground" data-quiet-note>
              {!hours ? (
                "Reminders go out at any hour. Set quiet hours to hold them until the morning."
              ) : options.data && options.data.zone === null ? (
                `${quietHoursWords(hours)}, in the shopper's local time. Peakhour does not know your store's time zone, so when it also cannot tell where a shopper is, a reminder may go out at any hour. Set it in your store settings.`
              ) : (
                <>{quietHoursWords(hours)}, in the shopper&apos;s local time. When Peakhour cannot tell where a shopper is, it uses your store&apos;s time{options.data ? ` (${options.data.zone})` : ""}. A reminder that comes due then goes out when they end.</>
              )}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-max">Most messages one shopper gets</Label>
            <Input id="wb-max" className="w-28" inputMode="numeric" value={max} disabled={save.isPending} onChange={(e) => { touch(); setMax(e.target.value); }} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="wb-days">In this many days</Label>
            <Input id="wb-days" className="w-28" inputMode="numeric" value={days} disabled={save.isPending} onChange={(e) => { touch(); setDays(e.target.value); }} />
          </div>
        </div>
        {steps.length > 0 && !summary.complete && (
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm" data-setup-row>
            <span><b>Setup</b> {setupRowWords(steps).replace(/^Setup /, "")}</span>
            <Link className="underline" href="/dashboard/commerce/carts/setup">See steps</Link>
          </div>
        )}
        {button && (
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm" data-button-row>
            <span><b>Get my cart on WhatsApp button</b> {buttonRowWords(button).text}</span>
            <Link className="underline" href="/dashboard/commerce/carts/button">{buttonRowWords(button).action}</Link>
          </div>
        )}
        {extras.failed?.test ? <p className="text-micro text-muted-foreground" data-last-test>Last test: <LastTestUnread onRetry={onRetry} /></p> : extras.test && <p className="text-micro text-muted-foreground" data-last-test>Last test: {lastTestWords(extras.test, formatDateTime)}</p>}
        <div className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold">The message</h3>
          <CartMessagePreview />
        </div>
        <p className="text-micro text-muted-foreground">This limit counts cart reminders and promo messages together; a cart reminder is sent first. {FEES_NOTE}</p>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {save.isError && <p role="alert" className="text-sm text-destructive">{save.error instanceof Error ? save.error.message : "We could not save that."} Nothing was changed.</p>}
        {save.isSuccess && !problem && <p role="status" className="text-sm text-muted-foreground">Saved.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onSave} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          <span className="text-micro text-muted-foreground">Turning reminders off asks first and stops messages that are already waiting.</span>
        </div>
        <TestSender extras={extras} onRetry={onRetry} />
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

/** The four tiles in the page's window, each against the window before. A change is left out, with the reason, where the window before is not wholly in the 60 days cart records are kept. */
function CartTiles({ extras, remindersOn, second }: { extras: CartStatusExtras; remindersOn: boolean; second: boolean }) {
  const { w, q } = useCartsRead();
  const { formatNumber } = useLocale();
  if (q.isPending) return <LoadingState shape="tiles" label="Loading your cart reminders" />;
  if (q.isError || !q.data) return <ErrorState what="your cart numbers" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const d = cartsReadOf(q.data);
  if (!d.tiles) return <p role="note" className="text-sm text-muted-foreground">The cart figures for a period are not available from this version of the service yet. Nothing was changed.</p>;
  const cur = d.tiles.current;
  const prior = d.tiles.prior;
  const vs = d.coverage.prior && !d.partial ? w.compareLabel : "";
  const delta = (a: number, b: number): TileDelta | undefined => tileDeltaOf(a, b, vs);
  const sale = (t: NonNullable<CartsRead["tiles"]>["current"]) => (t.recoveredByCurrency.length === 1 ? t.recoveredByCurrency[0]! : null);
  const salesNow = sale(cur);
  const salesBefore = sale(prior);
  const sameMoney = salesNow && salesBefore && salesNow.currency === salesBefore.currency;
  const recoveredDiff = cur.recovered - prior.recovered;
  const recoveredDelta: TileDelta | undefined = vs ? { value: recoveredDiff === 0 ? "no change" : formatNumber(Math.abs(recoveredDiff)), tone: recoveredDiff > 0 ? "good" : recoveredDiff < 0 ? "bad" : "flat", vs, srWord: recoveredDiff > 0 ? "more" : recoveredDiff < 0 ? "fewer" : "no change" } : undefined;
  return (
    <>
      <TileGrid>
        {/* ★ AC (owner 2026-12-23, review round 1): older api (funnel absent) keeps the old two tiles and an orders tile with no rate; otherwise the first three tiles come from the funnel, in its own window. */}
        {extras.funnel === undefined ? (
          <>
            <Tile label="Carts watched" value={formatNumber(cur.watched)} delta={delta(cur.watched, prior.watched)} source="left with a phone number and consent" />
            <Tile label="Reminders sent" value={formatNumber(cur.reminded)} delta={delta(cur.reminded, prior.reminded)} source={`up to ${second ? 2 : 1} per cart`} />
            <Tile label="Orders after a reminder" value={formatNumber(cur.recovered)} delta={recoveredDelta} source="checkout completed after a reminder" />
          </>
        ) : (
          <FunnelTiles funnel={extras.funnel} remindersOn={remindersOn} compare={w.compare} formatNumber={formatNumber} />
        )}
        <Tile
          label="Sales after a reminder"
          value={cur.recoveredByCurrency.length === 0 ? "None yet" : cur.recoveredByCurrency.map((x) => moneyMinor(x.minor, x.currency, formatNumber)).join(" + ")}
          delta={sameMoney ? delta(salesNow.minor, salesBefore.minor) : undefined}
          source="some would have come back anyway"
        />
      </TileGrid>
      {remindersOn && extras.funnel && funnelWindowLine(extras.funnel, w.days) ? <p role="note" className="text-micro text-muted-foreground" data-funnel-window>{funnelWindowLine(extras.funnel, w.days)}</p> : null}
      {d.partial ? (
        <p role="note" className="text-micro text-muted-foreground">There are more carts than can be read at once, so these figures are for the newest carts only and are lower than the real totals. No change is shown. Choose a shorter period for whole figures.</p>
      ) : !d.coverage.current ? (
        <p role="note" className="text-micro text-muted-foreground">Cart records are kept for {d.coverage.keptDays} days, so this period is only shown from {d.coverage.keptSince}. The numbers above are for the days kept.</p>
      ) : w.compare && !d.coverage.prior ? (
        <p role="note" className="text-micro text-muted-foreground">Cart records are kept for {d.coverage.keptDays} days, so the period before this one is not kept in full and no change is shown.</p>
      ) : null}
    </>
  );
}

/** "386 in this window · newest first", from the same read as the tiles (no second count). */
function CartsCount() {
  const { q } = useCartsRead();
  const { formatNumber } = useLocale();
  const d = q.data ? cartsReadOf(q.data) : null;
  const n = d?.tiles?.current.watched;
  return <span className="text-micro text-muted-foreground">{n === undefined ? "newest first" : `${d!.partial ? "at least " : ""}${formatNumber(n)} in this window · newest first`}</span>;
}

/** Sales recovered per week in the chosen period, with the same weeks of the period before dashed. One currency is drawn; a second one is named, never added in. */
function WeeklyRecovered() {
  const { w, q } = useCartsRead();
  const { formatNumber } = useLocale();
  const head = (right?: string) => (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-display text-[0.9375rem] font-semibold">Recovered sales by week</h2>
      {right && <span className="text-micro text-muted-foreground">{right}</span>}
    </div>
  );
  if (q.isPending) return <>{head()}<LoadingState shape="list" label="Loading the weekly chart" /></>;
  if (q.isError || !q.data) return <>{head()}<ErrorState what="the weekly recovered sales" reason="Nothing was changed." onRetry={() => void q.refetch()} /></>;
  const d = cartsReadOf(q.data);
  // a partial read has no honest prior (its older rows are the ones the cap cut), so no prior line; otherwise the currency is the one of either period, so a drop to nothing still draws against the prior
  const withPrior = w.compare && d.coverage.prior && !d.partial;
  // the drawn currency may come from the merged list, but the "others" note counts only the weeks shown now
  const { currency } = weeksOfCurrency(withPrior ? [...d.weeks, ...d.priorWeeks] : d.weeks);
  const { others } = weeksOfCurrency(d.weeks);
  if (!currency) return <>{head()}<p className="text-sm text-muted-foreground">No cart was recovered in {windowWords(w)}.</p></>;
  const points = cartWeekPoints(d, currency, withPrior);
  const fmt = (v: number) => moneyMinor(v, currency, formatNumber);
  const total = points.reduce((n, r) => n + r.value, 0);
  return (
    <>
      {head(withPrior ? `dashed: prior ${w.days} days` : undefined)}
      <TrendChart
        pillar="commerce"
        label="Recovered sales"
        priorLabel={`Prior ${w.days} days`}
        ariaLabel={`Recovered sales by week, ${windowWords(w)}: ${fmt(total)} in total`}
        data={points}
        valueFormatter={fmt}
        height={180}
      />
      <span className="text-micro text-muted-foreground">
        Weeks start on Monday, store time · {windowWords(w)}.{others.length > 0 ? ` Sales in ${others.join(", ")} are not added in.` : ""}
      </span>
    </>
  );
}

/** First and second reminder side by side, with the Meta fee estimate. "Read" is a share of the reminders whose record is kept: a dash, never 0%, where none is. */
function ByReminder() {
  const { w, q } = useCartsRead();
  const { formatNumber } = useLocale();
  if (q.isPending) return <LoadingState shape="list" label="Loading the reminders" />;
  if (q.isError || !q.data) return <ErrorState what="the results by reminder" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const d = cartsReadOf(q.data);
  return (
    <>
      <BreakdownTable
        caption={`Results by reminder, ${windowWords(w)}`}
        rowKey={(r: ReminderRow) => String(r.step)}
        rows={d.byReminder}
        empty={<p className="text-sm text-muted-foreground">No reminder was sent in {windowWords(w)}.</p>}
        columns={[
          { key: "step", header: "Reminder", render: (r: ReminderRow) => reminderLabel(r.step) },
          { key: "sent", header: "Sent", numeric: true, render: (r: ReminderRow) => formatNumber(r.sent), sortValue: (r: ReminderRow) => r.sent },
          { key: "read", header: "Read", numeric: true, render: (r: ReminderRow) => readRateWords(r.readRate), sortValue: (r: ReminderRow) => r.readRate ?? -1 },
          { key: "back", header: "Carts back", numeric: true, render: (r: ReminderRow) => formatNumber(r.cartsBack), sortValue: (r: ReminderRow) => r.cartsBack },
          { key: "sales", header: "Sales", numeric: true, render: (r: ReminderRow) => (r.salesByCurrency.length === 0 ? "None yet" : r.salesByCurrency.map((x) => moneyMinor(x.minor, x.currency, formatNumber)).join(" + ")) },
        ]}
      />
      <span className="text-micro text-muted-foreground" data-fees>{feesLine(d.fees, formatNumber)}</span>
    </>
  );
}

/** What the window's carts say, only where the numbers back it. An empty list is its own sentence, not an error. */
function WhatChanged() {
  const { w, q } = useCartsRead();
  if (q.isPending) return <LoadingState shape="list" label="Loading what changed" />;
  if (q.isError || !q.data) return <ErrorState what="what changed" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const insights = cartsReadOf(q.data).insights;
  if (insights.length === 0) return <p className="text-sm text-muted-foreground">Nothing stands out in {windowWords(w)} yet. This fills in as more carts are left and reminded.</p>;
  return (
    <ul className="flex flex-col gap-1.5 text-sm" data-insights>
      {insights.map((i) => (
        <li key={i.key}>{i.text}</li>
      ))}
    </ul>
  );
}
