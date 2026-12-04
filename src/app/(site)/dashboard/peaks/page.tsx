"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Zap, History, ArrowUpRight, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ChargeRecordCard } from "@/components/peaks/charge-record-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Link from "next/link";
import {
  useCreditsBalance,
  isNoPlan,
  NO_PLAN_COPY,
  NO_PLAN_HREF,
  NO_PLAN_ACTION,
  useCreditsRateCard,
  useCreditsHistory,
  getCapStatus,
  spendableCap,
  capRecoveryCta,
} from "@/hooks/use-credits";
import { peaksPrice } from "@/lib/peaks-price-label";
import {
  usePeaksPacks,
  buyPack,
  confirmPackPurchase,
  type PeaksPack,
} from "@/hooks/use-peaks-packs";
import { cardReason, packReason, packRefusalShownAsIs } from "@/lib/peaks-pack-copy";
import { bestValueKey, perThousandLabel } from "@/lib/peaks-pack-unit-price";
import type { CheckoutResult } from "@/components/upgrade/payment-modal";
import { PaymentModal } from "@/components/upgrade/payment-modal-lazy";
import { ApiError } from "@/lib/api";
import { toastUnhandledApiError } from "@/lib/toast-errors";
import { onePress } from "@/lib/one-press";
import { StoragePeaksCard } from "@/components/media/storage-peaks-card";
import { ShopperCapCard } from "@/components/dashboard/shopper-cap-card";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ConfirmAction } from "@/components/console";
import { PeaksOverview } from "@/components/peaks/peaks-overview";

// ── Formatting helpers ────────────────────────────────────────────────────

function fmtPeaks(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

/** One formatter for a pack price, so the card and the payment overlay cannot
 *  quote the same purchase differently (the api sends "49.00" to one and 49 to
 *  the other). Falls back to the raw string if the currency code is unknown. */
function fmtPrice(amount: string, currency: string): string {
  // `Number("")` and `Number(" ")` are BOTH 0 and pass Number.isFinite, so an
  // empty amount rendered as a real price of zero — the worst possible output
  // of a guard whose whole job is catching bad input on a money surface.
  if (!amount.trim()) return `${currency} ${amount}`;
  const n = Number(amount);
  if (!Number.isFinite(n)) return `${currency} ${amount}`;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${amount}`;
  }
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function fmtResetDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric" });
}

// ── Usage History Sheet ────────────────────────────────────────────────────

function UsageHistorySheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data, isLoading } = useCreditsHistory();

  const days = data?.days ?? [];
  const total = data?.total ?? 0;

  // Find max for bar scaling
  const maxPeaks = days.reduce((m, d) => Math.max(m, d.peaks), 1);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="size-4" />
            Usage History
          </SheetTitle>
          <SheetDescription>Peaks consumed per day over the last 30 days.</SheetDescription>
        </SheetHeader>

        <div className="mt-4 flex-1 overflow-auto px-1">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : days.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Zap className="size-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No Peaks used in the last 30 days.</p>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted-foreground">
                Total:{" "}
                <span className="font-semibold text-foreground">{fmtPeaks(total)} Peaks</span>
              </p>
              <div className="space-y-2">
                {[...days].reverse().map((d) => (
                  <div key={d.date} className="flex items-center gap-3">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground">
                      {fmtDate(d.date)}
                    </span>
                    <div className="flex flex-1 items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.max(2, (d.peaks / maxPeaks) * 100)}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-xs tabular-nums text-foreground">
                        {fmtPeaks(d.peaks)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── Buy more Peaks ─────────────────────────────────────────────────────────

function BuyPeaks({ noPlan = false, balanceLoading = false }: { noPlan?: boolean; /** The balance is not known yet: buying waits, so a no-plan business never sees a live Buy that turns off a moment later. */ balanceLoading?: boolean }) {
  const qc = useQueryClient();
  const search = useSearchParams();
  const { data, isLoading, isError } = usePeaksPacks();
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  // The pack waiting on the confirm: buying spends real money, so it asks first (rule E4).
  const [confirming, setConfirming] = useState<PeaksPack | null>(null);
  // ★ONE PRESS (owner answer 4: a double click on Pay never pays twice):
  //  lib/one-press.ts, while the purchase POST is in flight; while a payment
  //  payload is open, Buy is disabled and refuses by STATE (`checkout`).
  const [press] = useState(onePress);

  // The pack a link-out asked for (Shopify and the WordPress plugin both send
  // `?pack=`), highlighted so a merchant who already chose doesn't have to
  // choose again.
  const wanted = search.get("pack");

  // Stripe returns the buyer here with `?purchase=success&session_id=cs_…`.
  // Confirm synchronously so the new Peaks are visible on this paint rather
  // than whenever the webhook happens to land.
  //
  // ★AND STRIP THE PARAMS AFTERWARDS — the same thing the billing page does,
  // for the same reason. The ref guard survives StrictMode's double-effect but
  // NOT a remount, and nothing else removes the query string: a refresh or a
  // back-navigation re-fired the confirm and re-toasted "Peaks added", which on
  // a money surface reads as a second charge. It also keeps a Stripe session id
  // out of a URL the merchant might copy.
  const confirmed = useRef(false);
  useEffect(() => {
    if (confirmed.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id");
    // Gate on EITHER marker. A return that carries only `?purchase=success`
    // (no session id substituted) previously left the param in the URL forever
    // and said nothing at all.
    if (!sessionId && params.get("purchase") !== "success") return;
    confirmed.current = true;

    const stripParams = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("purchase");
      url.searchParams.delete("session_id");
      window.history.replaceState({}, "", url.toString());
    };
    // ★STRIPPED BEFORE THE AWAIT, not in the finally. The confirm round trip is
    // a Stripe retrieve plus a wallet credit — comfortably seconds — and the
    // ref guard is per-instance, so navigating away and back inside that window
    // remounted with a fresh ref and a URL that still carried the session id.
    // The double toast this was meant to stop simply moved.
    stripParams();

    if (!sessionId) {
      toast.success("Payment received — adding your Peaks…", {
        description: "This can take a few seconds to reflect.",
      });
      void qc.invalidateQueries({ queryKey: ["/v1/dashboard/credits"] });
      return;
    }

    void (async () => {
      try {
        const res = await confirmPackPurchase(sessionId);
        if (res.credited) {
          toast.success(
            res.credits ? `${res.credits.toLocaleString()} Peaks added.` : "Your Peaks have been added.",
          );
        } else if (res.reason !== "pending") {
          // ★ALLOWLIST, not a denylist. Only "pending" means "this really is
          // your purchase and the money is still settling". Everything else —
          // a retrieve that threw, a session that isn't ours, Stripe unwired,
          // or a charge nobody credited — establishes nothing, and an
          // affirmative money claim is the wrong default when we don't know.
          // Reporting the benign case by elimination is how
          // `?session_id=cs_anything` came to say "Payment received".
          void 0;
        } else {
          // NOT silence. `credited:false` means the session is still finalising
          // (an async payment method, or Stripe's redirect beating its own
          // bookkeeping) — the webhook will land. Saying nothing left a buyer
          // looking at an unchanged balance having just paid, which is the exact
          // failure this whole return path exists to prevent.
          toast.success("Payment received — adding your Peaks…", {
            description: "This can take a few seconds to reflect.",
          });
          // One follow-up refetch so a webhook landing moments later repaints
          // without the buyer reloading.
          setTimeout(
            () => void qc.invalidateQueries({ queryKey: ["/v1/dashboard/credits"] }),
            6000,
          );
        }
      } catch {
        // The webhook is the backstop — never turn a successful payment into an
        // error message on the buyer's return page.
      } finally {
        void qc.invalidateQueries({ queryKey: ["/v1/dashboard/credits"] });
      }
    })();
  }, [qc]);

  const start = async (packKey: string) => {
    if (checkout || !press.take()) return;
    setBusyKey(packKey);
    try {
      setCheckout(await buyPack(packKey));
    } catch (err) {
      // The packs route authors its refusals FOR the buyer, so those messages
      // are worth showing — but ONLY those. A duck-typed `err.message` admits
      // everything else the api client can throw: "Failed to fetch" from an
      // offline tab, "Missing authentication. Provide Authorization header…"
      // from an expired session, even "NEXT_PUBLIC_API_URL is not configured".
      // toast-errors.ts exists because of exactly this trap and says so.
      if (err instanceof ApiError && packRefusalShownAsIs(err.code)) {
        toast.error(err.message);
      } else {
        toastUnhandledApiError(err, "start checkout");
      }
    } finally {
      press.release();
      setBusyKey(null);
    }
  };

  // Dormant by design: no public priced pack means nothing to show at all,
  // rather than an empty card that reads like a fault. A FAILED read is a
  // different thing and must not be indistinguishable from it — otherwise a 500
  // silently removes the buy surface, including for someone who arrived on a
  // `?pack=` deep link from Shopify or WordPress.
  if (isError) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Buy more Peaks</CardTitle>
          <CardDescription className="mt-1">
            We couldn&apos;t load the top-up packs just now.{" "}
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() => void qc.invalidateQueries({ queryKey: ["/v1/billing/packs"] })}
            >
              Try again
            </button>
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (isLoading || !data || data.packs.length === 0) return null;

  // The api reports the country gate on the READ and enforces it on the POST —
  // so a surface that ignores it shows a live Buy button that can only 403.
  // `resolveBillingCountry` returns "DEFAULT" for an org with no stored country,
  // and DEFAULT is never live, so this is the common case rather than an edge.
  const countryBlocked =
    data.countryStatus === "blocked"
      ? "Peaks packs aren't available in your country."
      : data.countryStatus !== "live"
        ? "Peaks packs are coming soon in your country."
        : null;
  // A1: Peaks bought now could not be spent: there is no plan to spend them on. Buying is off, and the card says why with the plan link beside it.
  const cardBlocked = noPlan ? "Peaks can't be spent without an active plan, so buying is switched off." : cardReason(countryBlocked, data.packs);
  const canBuy = (p: PeaksPack) => p.purchasable && countryBlocked === null && !noPlan && !balanceLoading;
  // Same rule as the public /peaks page (lowest price per 1,000 Peaks, derived,
  // never stored), ranked among the packs this org can BUY: a badge on a
  // greyed-out button points the buyer at the one pack they can't have.
  const bestKey = bestValueKey(data.packs.filter(canBuy));

  return (
    <>
      <PaymentModal
        checkout={checkout}
        onOpenChange={(open) => {
          if (!open) setCheckout(null);
        }}
        onSuccess={() => {
          // Razorpay's overlay reports success in-page; the webhook does the
          // crediting, so refetch rather than assuming a number.
          toast.success("Payment received — your Peaks are on the way.");
          void qc.invalidateQueries({ queryKey: ["/v1/dashboard/credits"] });
        }}
      />

      <ConfirmAction
        open={confirming !== null}
        onOpenChange={(o) => { if (!o) setConfirming(null); }}
        title={confirming ? `Buy ${fmtPeaks(confirming.credits)} Peaks?` : "Buy Peaks?"}
        what={confirming ? `You pay ${fmtPrice(confirming.amount, confirming.currency)} once and ${confirming.credits.toLocaleString()} Peaks are added to your balance.` : ""}
        stops="Bought Peaks do not expire. They are used after your monthly allowance."
        cost={confirming ? `${fmtPrice(confirming.amount, confirming.currency)}, charged to your payment method` : undefined}
        confirmLabel={confirming ? `Yes, pay ${fmtPrice(confirming.amount, confirming.currency)}` : "Pay"}
        cancelLabel="Not now"
        onConfirm={() => { if (confirming) void start(confirming.key); }}
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Buy Peaks</CardTitle>
          <CardDescription className="mt-1">
            {cardBlocked ??
              "One-time top-ups. Bought Peaks don't expire and are used after your monthly allowance."}
            {noPlan ? (
              <>
                {" "}
                <Link href={NO_PLAN_HREF} className="underline underline-offset-2">
                  {NO_PLAN_ACTION}
                </Link>
              </>
            ) : null}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.packs.map((p) => {
              const best = p.key === bestKey;
              // `n` is already rounded to the cent, so toFixed(2) is exact.
              const unit = perThousandLabel(p, (n) => fmtPrice(n.toFixed(2), p.currency));
              // Only when it ADDS something. When every pack is blocked for the
              // same reason the card already says it once — repeating it under
              // each button turned one message into N+1 identical sentences,
              // which is what the card-level line existed to avoid.
              const reasonText = noPlan ? cardBlocked : packReason(countryBlocked, p.blockedReason);
              const reason = reasonText === cardBlocked ? null : reasonText;
              const reasonId = `pack-reason-${p.key.replace(/[^a-z0-9]/gi, "-")}`;
              return (
                <div
                  key={p.key}
                  className={`flex flex-col gap-3 rounded-xl border p-4 ${
                    p.key === wanted ? "border-primary ring-primary/20 ring-2" : ""
                  }`}
                >
                  <div>
                    <p className="font-medium">
                      {p.name}
                      {/* The pre-selection is otherwise conveyed by a ring only,
                          which a screen reader cannot see. */}
                      {p.key === wanted ? <span className="sr-only"> (the pack you chose)</span> : null}
                      {best ? (
                        <span className="bg-primary/10 text-primary ml-2 rounded-full px-2 py-0.5 text-xs font-semibold">
                          Best value
                        </span>
                      ) : null}
                    </p>
                    <p className="text-muted-foreground text-sm">{fmtPeaks(p.credits)} Peaks</p>
                    {unit ? <p className="text-muted-foreground text-xs tabular-nums">{unit}</p> : null}
                  </div>
                  <div className="mt-auto flex items-end justify-between gap-2">
                    <span className="text-lg font-semibold tabular-nums">
                      {fmtPrice(p.amount, p.currency)}
                    </span>
                    <Button
                      size="sm"
                      disabled={!canBuy(p) || busyKey !== null || checkout !== null}
                      aria-busy={busyKey === p.key}
                      {...(reason && !canBuy(p) ? { "aria-describedby": reasonId } : {})}
                      onClick={() => setConfirming(p)}
                    >
                      {busyKey === p.key ? "Opening…" : `Buy · ${fmtPrice(p.amount, p.currency)}`}
                    </Button>
                  </div>
                  {/* Per-pack reason, so a mixed catalogue explains each greyed
                      button rather than leaving the card copy to cover one. */}
                  {reason && !canBuy(p) ? (
                    <p id={reasonId} className="text-muted-foreground text-xs">
                      {reason}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────

export default function PeaksPage() {
  const { data: balance, isLoading: balanceLoading } = useCreditsBalance();
  const { data: rateCard, isLoading: rateLoading } = useCreditsRateCard();
  const [historyOpen, setHistoryOpen] = useState(false);

  // ⚠️★AGAINST THE SPENDABLE CAP, AND THE PAUSE COMES FROM THE SERVER. This page
  //  is where every cap CTA now lands, and it was the last surface still deriving
  //  both from `used / hardCap`: a paid, unblocked org clicked "Buy Peaks" and
  //  arrived at "AI features are paused" beside an "Upgrade" button — the exact
  //  false pause and dead-end CTA fixed in the banner and the chip. See
  //  `getCapStatus` for why `used` cannot answer this question.
  const cap = balance && !balance.unlimited ? spendableCap(balance) : 0;
  const pct =
    balance && !balance.unlimited && cap > 0
      ? Math.min(100, Math.round((balance.used / cap) * 100))
      : 0;
  const capStatus = getCapStatus(balance);

  const capColor =
    balance && !balance.unlimited
      ? capStatus === "hard"
        ? "bg-destructive"
        : pct >= 80
          ? "bg-warning"
          : "bg-primary"
      : "bg-primary";

  return (
    <>
      <UsageHistorySheet open={historyOpen} onOpenChange={setHistoryOpen} />

      <PageShell width="standard">
        {/* Page header */}
        <PageHeader
          icon={<Zap className="mt-0.5 size-6" />}
          title="Peaks"
          description={
            isNoPlan(balance)
              ? "The Peaks that power every feature. Your Peaks are available once a plan is active."
              : "The Peaks that power every feature. Resets monthly on your billing date."
          }
          actions={
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => setHistoryOpen(true)}
            >
              <History className="size-4" />
              Usage history
            </Button>
          }
        />

        <PeaksOverview />

        {/* ── Balance card ──────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Your Balance</CardTitle>
            {balance && !balance.unlimited && !isNoPlan(balance) && balance.resetAt && (
              <CardDescription>
                Resets on {fmtResetDate(balance.resetAt)}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            {balanceLoading ? (
              <div className="h-16 animate-pulse rounded-md bg-muted" />
            ) : !balance ? (
              <p className="text-sm text-muted-foreground">Could not load balance.</p>
            ) : balance.unlimited ? (
              <div className="flex items-center gap-3">
                <span className="text-4xl font-bold tracking-tight">∞</span>
                <span className="text-muted-foreground">Unlimited Peaks</span>
              </div>
            ) : isNoPlan(balance) ? (
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {NO_PLAN_COPY}
                  {balance.topUpBalance > 0 ? ` The ${fmtPeaks(balance.topUpBalance)} Peaks you bought are kept and can be spent again once a plan is active.` : ""}
                </p>
                <Button size="sm" variant="outline" asChild className="gap-1">
                  <Link href={NO_PLAN_HREF}>
                    Choose a plan
                    <ArrowUpRight className="size-3" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-end justify-between">
                  <div>
                    <span className="text-4xl font-bold tabular-nums tracking-tight">
                      {fmtPeaks(balance.remaining)}
                    </span>
                    <span className="ml-2 text-muted-foreground">
                      {/* `remaining` already counts purchased Peaks, so the
                          denominator must too — against `hardCap` this card read
                          "7,000 / 5,000 remaining" for a top-up holder while the
                          chip in the top bar showed the other denominator. */}
                      / {fmtPeaks(cap)} remaining
                    </span>
                  </div>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {pct}% used
                  </span>
                </div>
                {/* Styled progress bar — uses a raw div so we can color-code it */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${capColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {capStatus !== "none" && (
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">
                      {capStatus === "hard"
                        ? "Your store's assistant is not answering shoppers, and new AI work will not start, until your Peaks reset."
                        : "Getting close — your store's assistant stops answering shoppers when you hit the limit."}
                    </p>
                    {/* ⚠️★NO BUTTON ON THE PAID PATH, because the action IS this
                        page: "Buy more Peaks" renders directly below. The old
                        hardcoded "Upgrade" sent a Suite customer to billing with
                        nothing above them to buy; a Buy-Peaks button here would
                        just link to the page they are already on. Only a free
                        tier has somewhere else to go. */}
                    {!balance.topUpUsable && (
                      <Button size="sm" variant="outline" asChild className="gap-1">
                        <Link href={capRecoveryCta(balance).href}>
                          {capRecoveryCta(balance).label}
                          <ArrowUpRight className="size-3" />
                        </Link>
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Buy more Peaks ────────────────────────────────────────── */}
        {/* Suspense: BuyPeaks reads useSearchParams (the ?pack= deep link and
            Stripe's ?session_id= return), which Next requires a boundary for. */}
        <Suspense fallback={null}>
          <BuyPeaks noPlan={isNoPlan(balance)} balanceLoading={balanceLoading} />
        </Suspense>

        {/* ── Storage: its own line, apart from AI work ────────────── */}
        <StoragePeaksCard />
        <ShopperCapCard />

        {/* ── What was charged, charge by charge ────────────────────── */}
        <ChargeRecordCard />

        {/* ── Rate card ─────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Rate card</CardTitle>
                <CardDescription className="mt-1">
                  {/* ⚠️"Actual usage varies by output length" was here, and
                      it is false: `peaksForUsageRow` charges the row's price
                      flat — or the quote the merchant accepted — and reads no
                      token count at all. */}
                  The Peaks each task costs when it runs — or, for a task
                  that happens as an event (a boost, an X message), each time
                  it happens. The price does not depend on how long the output
                  is.
                </CardDescription>
              </div>
              {rateLoading && (
                <RefreshCw className="size-4 animate-spin text-muted-foreground" />
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {rateLoading ? (
              <div className="space-y-2 p-6">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="h-8 animate-pulse rounded-md bg-muted" />
                ))}
              </div>
            ) : !rateCard || rateCard.useCases.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                Rate card not available. Contact support if this persists.
              </p>
            ) : (
              <div
                role="region"
                aria-label="Peaks per task"
                tabIndex={0}
                className="w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring [&_[data-slot=table-container]]:overflow-visible"
              >
              {/* Scroller is this wrapper, not ui/table's container (made overflow-visible), so it can take focus. */}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Feature</TableHead>
                    {/* ★ONE PRICE COLUMN. This was "Min Peaks / call" beside
                        "Rate multiplier", and the first read a field no priced
                        row sets — so it said 0 for every paid act — while the
                        second held the real price under a name implying it
                        multiplies something. The rollup charges the
                        multiplier flat, per act; see `peaksPrice`. */}
                    <TableHead className="text-right">Peaks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rateCard.useCases.map((u) => (
                    <TableRow key={u.useCase}>
                      <TableCell className="font-medium">
                        {u.label}
                        {u.description && (
                          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                            {u.description}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {/* ★"Free", not "—" and not "0". The api derives `free`
                            precisely so this branch exists: a zero price and a
                            free task are the same number and a different
                            promise. A dash reads as "not applicable", which on
                            the safety check — the one thing we most want a
                            merchant to know costs nothing — is the opposite of
                            what it says. */}
                        {peaksPrice(u).free ? (
                          <Badge variant="secondary" className="font-medium">
                            {peaksPrice(u).label}
                          </Badge>
                        ) : (
                          <span className="tabular-nums">{peaksPrice(u).label}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Explainer ─────────────────────────────────────────────── */}
        <p className="text-xs text-muted-foreground">
          1,000 Peaks is about $1. Peaks are consumed when the AI runs — not when you
          write or edit. Your plan&apos;s monthly Peaks reset each month; Peaks you buy
          never expire.
        </p>
      </PageShell>
    </>
  );
}
