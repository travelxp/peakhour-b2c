"use client";

import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { useOfferResults } from "@/hooks/use-commerce-offers";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { discountWords } from "@/lib/api/commerce-offers";
import { ApiError } from "@/lib/api";
import { fmtNum } from "@/lib/number-format";
import {
  HOW_WE_COUNT,
  NOT_KNOWN,
  PAYMENT_FEE_HREF,
  PROFIT_WHY,
  STATUS_TONE,
  STATUS_WORDS,
  TEST_WORDS,
  audienceWords,
  compareNote,
  DAILY_NOT_AVAILABLE,
  codesWords,
  comparedWords,
  costMissingWords,
  dayWords,
  howWords,
  measuredLeftOut,
  offerRange,
  overlapWords,
  productsWords,
  rangeWords,
  zoneName,
  type OfferResults,
} from "@/lib/api/offer-results";

/**
 * OF-5: the Offer results screen (Commerce > Offers > Offer results; owner-approved 2026-12-23, prototype `#commerce-offer-results`). ONE screen for every state of one offer: live, scheduled, waiting to be measured,
 * measured, could not be measured, cost missing (an overlay on a live or ended offer) and could not load. ★FREE TO VIEW: no Peaks price anywhere. ★A figure the api did not state says "Not known", never 0; a failed
 * read is an error with a retry. ★Every date is the business's own day (the api sends them as business days), never the browser's.
 */

export const NO_RESULTS_TITLE = "No results yet";
export const CANT_LOAD_NOTE = "Nothing is shown as zero until we can read it.";
export const TEST_NOTE_FALLBACK = "The test compares this offer's products with their earlier orders.";
export const NOT_FOUND_REASON = "That offer was not found, or it has not started in your store.";
export const WAIT_WORDS = "We wait 14 days after an offer ends so late cash-on-delivery orders settle. The figures above are live and can still change.";

export function OfferResultsPage({ campaignId }: { campaignId: string }) {
  const q = useOfferResults(campaignId);
  if (q.isLoading) return <PageShell width="standard"><LoadingState shape="tiles" label="Loading the results" /></PageShell>;
  if (q.isError || !q.data) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <PageShell width="standard">
        <BackLink />
        {notFound ? (
          <EmptyState title={NO_RESULTS_TITLE} text={NOT_FOUND_REASON} />
        ) : (
          <>
            <ErrorState what="the results" reason="Try again." onRetry={() => void q.refetch()} requestId={q.error instanceof ApiError ? q.error.requestId : undefined} />
            <p className="text-micro text-muted-foreground">{CANT_LOAD_NOTE}</p>
          </>
        )}
      </PageShell>
    );
  }
  return <PageShell width="standard"><OfferResultsView r={q.data} onCheckAgain={() => void q.refetch()} /></PageShell>;
}

function BackLink() {
  return (
    <Link href="/dashboard/commerce/offers" className="w-fit text-sm text-muted-foreground hover:text-foreground">
      ‹ Offers
    </Link>
  );
}

/** The screen for a result already read (the page and the tests both render this). */
export function OfferResultsView({ r, onCheckAgain }: { r: OfferResults; onCheckAgain?: () => void }) {
  const { locale } = useLocale();
  const zone = zoneName(r.timezone, locale);
  const chips = [offerRange(r, locale) || scheduledRange(r, locale), zone, r.dayOf ? `day ${r.dayOf.day} of ${r.dayOf.of}` : null].filter(Boolean).join(" · ");
  return (
    <div data-slot="offer-results" className="flex flex-col gap-4">
      <BackLink />
      <PageHeader
        title={r.title}
        actions={<Button asChild variant="outline"><Link href="/dashboard/commerce/offers">Back to Offers</Link></Button>}
        description={
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone={STATUS_TONE[r.status]}>{r.stopped && r.status === "ended" ? "Stopped" : STATUS_WORDS[r.status]}</StatusPill>
            {[chips, productsWords(r), audienceWords(r.audience), howWords(r)].filter(Boolean).map((c) => (
              <span key={c} className="rounded-full border px-2 py-0.5 text-micro">{c}</span>
            ))}
          </span>
        }
      />
      {r.cap && <CapLine cap={r.cap} />}
      {r.state === "scheduled" && <Scheduled r={r} locale={locale} zone={zone} />}
      {r.state === "unmeasurable" && <Unmeasurable r={r} onCheckAgain={onCheckAgain} />}
      {r.figures && r.state !== "unmeasurable" && <Figures r={r} />}
      {r.measured && <MeasuredBlock r={r} locale={locale} />}
      {r.waiting && <WaitingBlock r={r} locale={locale} />}
      {r.test && r.test.kind === "pair" && r.test.verdict && <TestBlock r={r} />}
      <HowWeCount zone={zone} />
    </div>
  );
}

/** The limit per order and what it leaves of the percentage, in the Running card's words. */
function CapLine({ cap }: { cap: NonNullable<OfferResults["cap"]> }) {
  const money = useCommerceMoney();
  return <p data-slot="offer-cap" className="text-sm">{discountWords({ depthPercent: cap.depthPercent, cap }, (m, c) => money(m, c, { decimals: true }))}</p>;
}

function scheduledRange(r: OfferResults, locale: string | undefined): string {
  if (!r.startsAt || !r.endsAt) return "";
  const day = (iso: string, back = 0) => localDay(new Date(Date.parse(iso) - back), r.timezone);
  return rangeWords(day(r.startsAt), day(r.endsAt, 1), locale);
}

/** The business's calendar day of an instant (YYYY-MM-DD), by the business's zone and never the browser's. */
function localDay(at: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

function Scheduled({ r, locale, zone }: { r: OfferResults; locale: string | undefined; zone: string }) {
  const when = r.startsAt ? new Intl.DateTimeFormat(locale, { timeZone: r.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(r.startsAt)) : null;
  return (
    <EmptyState title={NO_RESULTS_TITLE} text={`This offer starts${when ? ` on ${when.replace(",", " at")}` : ""} ${zone}. Orders, sales, discount and profit appear here as orders come in.`} />
  );
}

function Unmeasurable({ r, onCheckAgain }: { r: OfferResults; onCheckAgain?: () => void }) {
  const why = r.unmeasurable;
  return (
    <>
      <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
        <span className="min-w-0 flex-1"><b>We could not measure this offer.</b> {why?.sentence}</span>
        {onCheckAgain && <Button size="sm" variant="outline" onClick={onCheckAgain}>Check again</Button>}
      </div>
      <Card title="Results" right="not known">
        <TileGrid>
          {["Orders with the offer", "Sales with the offer", "Discount given", "Profit after discount"].map((l) => (
            <Tile key={l} label={l} na={NOT_KNOWN} source="orders can't be matched to this offer" />
          ))}
        </TileGrid>
      </Card>
    </>
  );
}

function Card({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {right ? <span className="text-micro text-muted-foreground">{right}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Figures({ r }: { r: OfferResults }) {
  const f = r.figures!;
  const money = useCommerceMoney();
  const { locale } = useLocale();
  const cur = r.currency;
  const m = (minor: number | null) => (minor === null ? NOT_KNOWN : money(minor, cur, { decimals: true }));
  const c = r.compare;
  // the comparison is about YOUR PRODUCTS' orders (every buyer), so it sits in the sub-line, never as a change chip beside a number that counts only the orders that used the offer
  const ordersNote = c ? compareNote("Orders", fmtNum(c.orders.now), fmtNum(c.orders.before), c.orders.before === 0, c.orders.changePct) : "comparison not available";
  const salesNote = c ? compareNote("Sales", c.sales.nowMinor === null ? null : m(c.sales.nowMinor), c.sales.beforeMinor === null ? null : m(c.sales.beforeMinor), c.sales.beforeMinor === 0, c.sales.changePct) : "comparison not available";
  const profitNote = c ? compareNote("Profit", c.profit.nowMinor === null ? null : m(c.profit.nowMinor), c.profit.beforeMinor === null ? null : m(c.profit.beforeMinor), c.profit.beforeMinor === 0, c.profit.changePct) : "comparison not available";
  const updated = r.state === "live" ? updatedWords(r, locale) : "";
  const codes = codesWords(r);
  const overlap = overlapWords(r);
  return (
    <>
      <Card title="Results" right="orders, sales, discount and profit">
        <span className="text-micro text-muted-foreground">{updated}{comparedWords(r, locale)}</span>
        <TileGrid>
          {f.orders.value === null ? (
            <Tile label="Orders with the offer" na={NOT_KNOWN} source="the orders could not be counted just now" />
          ) : (
            <Tile label="Orders with the offer" value={fmtNum(f.orders.value)} source={<>used the offer<br />{ordersNote}</>} />
          )}
          {f.sales.valueMinor === null ? (
            <Tile label="Sales with the offer" na={NOT_KNOWN} source={PROFIT_WHY[f.profit.unknownReason ?? ""] ?? "the sales could not be added up"} />
          ) : (
            <Tile label="Sales with the offer" value={m(f.sales.valueMinor)} source={<>at full price, before the discount<br />{salesNote}</>} />
          )}
          <DiscountTile r={r} m={m} />
          {f.profit.valueMinor === null ? (
            <Tile
              label="Profit after discount"
              na={`${NOT_KNOWN} yet`}
              source={
                <>
                  {f.profit.unknownReason === "no_cost" && r.costMissing ? costMissingWords(r.costMissing) : (PROFIT_WHY[f.profit.unknownReason ?? ""] ?? NOT_KNOWN)}
                  {f.profit.unknownReason === "no_cost" && (
                    <>
                      <br />
                      <Button asChild size="sm" variant="outline" className="mt-1.5"><Link href="/dashboard/commerce/products">Add costs in Products</Link></Button>
                    </>
                  )}
                </>
              }
            />
          ) : (
            <Tile
              label="Profit after discount"
              value={m(f.profit.valueMinor)}
              source={
                <>
                  after the discount, costs and channel fees<br />{profitNote}
                  {!f.profit.feesIncluded && (
                    <>
                      <br />
                      <StatusPill tone="med" className="mt-1">Before payment fees</StatusPill>
                      {r.paymentFeeSettable ? <Link href={PAYMENT_FEE_HREF} className="ml-1.5 underline">Set your payment fee</Link> : null}
                    </>
                  )}
                </>
              }
            />
          )}
        </TileGrid>
        {codes && <span className="text-micro text-muted-foreground">{codes}</span>}
        {overlap && <span data-slot="offer-overlap" className="text-micro text-muted-foreground">{overlap}</span>}
      </Card>
      <ChartCard r={r} />
    </>
  );
}

/** "Figures so far, updated today at 4:10 pm. " in the business's zone. */
function updatedWords(r: OfferResults, locale: string | undefined): string {
  const at = new Date(r.updatedAt);
  const time = new Intl.DateTimeFormat(locale, { timeZone: r.timezone, hour: "numeric", minute: "2-digit" }).format(at);
  return `Updated at ${time}. `;
}

function DiscountTile({ r, m }: { r: OfferResults; m: (minor: number | null) => string }) {
  const d = r.figures!.discount;
  if (d.valueMinor === null) return <Tile label="Discount given" na={NOT_KNOWN} source={d.spendLimitMinor === null ? "the orders did not say what was taken off" : `the orders did not say what was taken off, of your ${m(d.spendLimitMinor)} limit`} />;
  return (
    <Tile
      label="Discount given"
      value={m(d.valueMinor)}
      source={
        <>
          {d.usedPct !== null && d.spendLimitMinor !== null ? `${fmtNum(d.usedPct)}% of your ${m(d.spendLimitMinor)} limit` : "no spend limit recorded"} · none in the days before it started
          {d.usedPct !== null && (
            <span role="meter" aria-label="Spend limit used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.usedPct} className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-brand" style={{ width: `${d.usedPct}%` }} />
            </span>
          )}
        </>
      }
    />
  );
}

function ChartCard({ r }: { r: OfferResults }) {
  const { locale } = useLocale();
  const shown = r.days.filter((d) => d.offerOrders !== null);
  const hasBefore = shown.some((d) => d.beforeOrders !== null);
  const data = shown.map((d) => ({ date: d.day, value: d.offerOrders ?? 0, ...(hasBefore && d.beforeOrders !== null ? { prior: d.beforeOrders } : {}) }));
  const last = data[data.length - 1];
  const offerRangeText = shown.length > 0 ? rangeWords(shown[0]!.day, shown[shown.length - 1]!.day, locale) : "";
  const beforeRangeText = r.before ? rangeWords(r.before.firstDay, r.before.lastDay, locale) : "";
  if (!r.compare) {
    return (
      <Card title="Orders each day" right="orders of these products">
        <span data-slot="offer-daily-unavailable">{DAILY_NOT_AVAILABLE}</span>
      </Card>
    );
  }
  const aria = `Orders of these products each day, during the offer: ${data.map((d) => d.value).join(", ")}.${hasBefore ? ` The same days before it started: ${data.map((d) => d.prior ?? 0).join(", ")}.` : ""}`;
  return (
    <Card title="Orders each day" right="orders of these products, during the offer against the same hours before">
      <TrendChart
        data={data}
        pillar="commerce"
        label="With the offer"
        priorLabel="The same days before it started"
        ariaLabel={aria}
        valueFormatter={(v) => fmtNum(v)}
        emptyLabel={last ? `Day 1: ${fmtNum(last.value)} ${last.value === 1 ? "order" : "orders"}. The chart appears from day 2.` : "No days to chart yet."}
      />
      <div className="flex flex-wrap gap-4 text-micro text-muted-foreground">
        <span><i aria-hidden className="mr-1.5 inline-block w-5 border-t-2 border-solid align-middle" style={{ borderColor: "var(--chart-1)" }} />With the offer ({offerRangeText})</span>
        {hasBefore && <span><i aria-hidden className="mr-1.5 inline-block w-5 border-t-2 border-dashed align-middle" style={{ borderColor: "var(--muted-foreground)" }} />The same days before it started ({beforeRangeText})</span>}
        {r.state === "live" && r.dayOf && r.dayOf.day < r.dayOf.of && <span>{fmtNum(r.dayOf.of - r.dayOf.day)} more {r.dayOf.of - r.dayOf.day === 1 ? "day" : "days"} still to come</span>}
      </div>
    </Card>
  );
}

function MeasuredBlock({ r, locale }: { r: OfferResults; locale: string | undefined }) {
  const m = r.measured!;
  const money = useCommerceMoney();
  const cur = m.currency;
  const left = measuredLeftOut(m);
  return (
    <Card title="Measured result" right={m.measuredAt ? `taken ${dayWords(localDay(new Date(m.measuredAt), r.timezone), locale)}, 14 days after it ended` : "taken 14 days after it ended"}>
      <TileGrid>
        <Tile label="Orders" value={fmtNum(m.orders)} source="used the offer" />
        <Tile label="Sales after the discount" value={money(m.revenueMinor, cur, { decimals: true })} source="cash on delivery not yet paid left out" />
        {m.discountMinor === null ? <Tile label="Discount given" na={NOT_KNOWN} source="the orders did not say" /> : <Tile label="Discount given" value={money(m.discountMinor, cur, { decimals: true })} source="final" />}
      </TileGrid>
      {left && <span className="text-micro text-muted-foreground">{left}</span>}
    </Card>
  );
}

function WaitingBlock({ r, locale }: { r: OfferResults; locale: string | undefined }) {
  const w = r.waiting!;
  const due = w.dueAt ? dayWords(localDay(new Date(w.dueAt), r.timezone), locale) : null;
  return (
    <Card title="Measured result" right={due ? `due ${due}` : undefined}>
      <span>{WAIT_WORDS}</span>
      <span role="meter" aria-label="Days waited" aria-valuemin={0} aria-valuemax={w.of} aria-valuenow={w.day} className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.round((w.day / w.of) * 100)}%` }} />
      </span>
      <span className="text-micro text-muted-foreground">Day {w.day} of {w.of}. Nothing to do.</span>
    </Card>
  );
}

function TestBlock({ r }: { r: OfferResults }) {
  const t = r.test!;
  const money = useCommerceMoney();
  const w = TEST_WORDS[t.verdict!];
  const res = t.result?.measurable ? t.result : null;
  const lines: string[] = [];
  if (res && res.extraOrdersLow !== null && res.extraOrdersHigh !== null) lines.push(`About ${fmtNum(Math.round(res.extraOrdersLow))} to ${fmtNum(Math.round(res.extraOrdersHigh))} more orders than expected.`);
  if (res && res.netLowMinor !== null && res.netHighMinor !== null && res.currency) lines.push(`Profit after the discount: ${money(res.netLowMinor, res.currency, { decimals: true })} to ${money(res.netHighMinor, res.currency, { decimals: true })}${res.beforePaymentFees ? ", before payment fees" : ""}.`);
  return (
    <Card title="Offer test" right={<StatusPill tone={w.tone}>{w.text}</StatusPill>}>
      {t.reason && <span>{t.reason}</span>}
      {lines.map((l) => <span key={l}>{l}</span>)}
      <span className="text-micro text-muted-foreground">{t.comparison ?? TEST_NOTE_FALLBACK}</span>
    </Card>
  );
}

function HowWeCount({ zone }: { zone: string }) {
  return (
    <Card title="How we count" right="free to view">
      <ul className="flex list-disc flex-col gap-0.5 pl-4.5 text-sm text-muted-foreground">
        {HOW_WE_COUNT.map((l) => <li key={l}>{l}</li>)}
        <li>Days follow your business time zone, {zone}.</li>
      </ul>
    </Card>
  );
}
