"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { StatusPill } from "@/components/console/status-pill";
import { useAddOfferCode, useStopOffer } from "@/hooks/use-commerce-offers";
import { useCommerceMoney } from "@/hooks/use-commerce-money";
import { useLocale } from "@/hooks/use-locale";
import { useActiveStore } from "@/providers/active-store-provider";
import { DECIDER_REASON } from "@/lib/commerce-decide";
import {
  CODE_CHANNELS,
  addCodeMessage,
  channelLabel,
  codeStateWords,
  discountWords,
  offerActionFailure,
  salesProfitWords,
  stateTone,
  stateWords,
  validOwnCode,
  WHY_CODE_OFF_STAGE,
  type OfferCode,
  type OfferCodes,
  type RunningOffer,
} from "@/lib/api/commerce-offers";

export const NO_RUNNING_TITLE = "No offers running";
export const NO_RUNNING_TEXT = "When you approve an idea, its offer shows here with its codes and when it ends.";
export const NO_ENDED_TITLE = "No ended offers yet";
export const NO_ENDED_TEXT = "Offers that finish, or that you stop, are kept here.";
export const COPY_NOTE = "Copied codes go into promos, posts and the shop counter as they are. Only an owner or admin can start, stop or add a code.";
export const AUTOMATIC_NOTE = "This offer gives its discount automatically, so it has no codes. Stop it and make a code offer to use codes.";

/** Copy a code. A browser that refuses (no permission, not a secure page) says so and shows the code to select by hand. */
export async function copyCode(code: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(code);
    return true;
  } catch {
    return false;
  }
}

/** The Running or Ended tab: one card per offer, so a phone never scrolls sideways. */
export function OfferList({ offers, ended, canDecide, codeWriting, timezone }: { offers: RunningOffer[]; ended: boolean; canDecide: boolean; codeWriting: "on" | "stage"; timezone: string | null }) {
  if (offers.length === 0) {
    return ended ? <EmptyState title={NO_ENDED_TITLE} text={NO_ENDED_TEXT} /> : <EmptyState title={NO_RUNNING_TITLE} text={NO_RUNNING_TEXT} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={ended ? "Ended offers" : "Running offers"} className="flex flex-col gap-3">
        {offers.map((o) => (
          <li key={o.campaignId}>
            <OfferCard offer={o} canDecide={canDecide} codeWriting={codeWriting} timezone={timezone} />
          </li>
        ))}
      </ul>
      {!ended && <p className="text-micro text-muted-foreground">{COPY_NOTE}</p>}
    </div>
  );
}

/** "12 Dec" in the store's own time zone (a zone the browser does not know falls back to the viewer's). */
export function useOfferDate(timezone: string | null) {
  // null while the business's zone is unread or unreadable, so the sentence drops or rewords the date instead of printing "-"
  const { formatDateOrNull } = useLocale();
  return (iso: string | null) => {
    if (!iso) return null;
    try {
      return formatDateOrNull(iso, { day: "numeric", month: "short", ...(timezone ? { timeZone: timezone } : {}) });
    } catch {
      return formatDateOrNull(iso, { day: "numeric", month: "short" });
    }
  };
}

function OfferCard({ offer, canDecide, codeWriting, timezone }: { offer: RunningOffer; canDecide: boolean; codeWriting: "on" | "stage"; timezone: string | null }) {
  const date = useOfferDate(timezone);
  const money = useCommerceMoney();
  const store = useActiveStore();
  const stop = useStopOffer();
  const [confirmStop, setConfirmStop] = useState(false);
  const [adding, setAdding] = useState(false);
  const ends = date(offer.endsAt);
  const starts = date(offer.startsAt);
  const isCode = offer.codes.reach === "code";
  const over = offer.state === "ended" || offer.state === "stopped" || offer.state === "failed";
  const when = over ? (ends ? `Ended ${ends}` : null) : offer.state === "scheduled" && starts ? `Starts ${starts}${ends ? `, ends ${ends}` : ""}` : ends ? `Ends ${ends}` : null;
  const note = offer.reason ?? offer.holdReason ?? null;
  const where = store.store?.shopDomain ? `On ${store.store.shopDomain}` : "On your store";

  const doStop = () =>
    stop.mutate(
      { actionId: offer.actionId },
      {
        onSuccess: () => toast.success("Offer stopped.", { description: "Its discount is coming off your store." }),
        onError: (e) => toast.error("Couldn't stop that offer.", { description: offerActionFailure(e, "stop") }),
      },
    );

  return (
    <section data-slot="offer-card" aria-label={offer.title} className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <div className="flex min-w-48 flex-1 flex-col gap-0.5">
          <b className="text-sm">{offer.title}</b>
          <span className="text-micro text-muted-foreground">
            {[discountWords(offer, (m, c) => money(m, c, { decimals: true })), when].filter(Boolean).join(" · ")}
          </span>
        </div>
        <StatusPill tone={stateTone(offer.state)}>{stateWords(offer)}</StatusPill>
        <StatusPill tone="info">{isCode ? "With a code" : "Automatic at checkout"}</StatusPill>
      </div>
      {note && <p className="text-micro text-muted-foreground">{note}</p>}
      {(offer.state === "live" || over) && offer.state !== "failed" && <Totals offer={offer} />}

      {isCode ? (
        <Codes codes={offer.codes.codes} sentences={offer.codes.sentences} />
      ) : (
        !over && <p className="text-micro text-muted-foreground">{AUTOMATIC_NOTE}</p>
      )}

      {offer.state !== "failed" && offer.state !== "held" && offer.state !== "pending" && (
        <div className="flex flex-wrap items-center gap-1.5">
          {/* OF-5: results for every Running and Ended offer (a Scheduled one opens the same screen with no figures yet). Free to view. */}
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/commerce/offers/${encodeURIComponent(offer.campaignId)}`}>See results</Link>
          </Button>
        </div>
      )}

      {!over && (
        <div className="flex flex-wrap items-center gap-1.5">
          {isCode && (
            <Button size="sm" variant="outline" aria-expanded={adding} disabled={!canDecide || codeWriting !== "on"} title={!canDecide ? DECIDER_REASON : codeWriting !== "on" ? WHY_CODE_OFF_STAGE : undefined} onClick={() => setAdding((v) => !v)}>
              Add a code
            </Button>
          )}
          {offer.can.stop && (
            <Button size="sm" variant="outline" disabled={!canDecide || stop.isPending} title={canDecide ? undefined : DECIDER_REASON} onClick={() => setConfirmStop(true)}>
              {stop.isPending ? "Stopping…" : "Stop"}
            </Button>
          )}
          {!canDecide && <span className="text-micro text-muted-foreground">{DECIDER_REASON}</span>}
        </div>
      )}
      {adding && isCode && <AddCode offer={offer} onDone={() => setAdding(false)} />}
      {!over && isCode && canDecide && codeWriting === "on" && !adding && offer.codes.suggestion && <QuickAddCode offer={offer} suggestion={offer.codes.suggestion} />}

      <ConfirmAction
        open={confirmStop}
        onOpenChange={setConfirmStop}
        title="Stop this offer?"
        what={`${offer.title} ends now and its discount comes off your store. Shoppers stop getting it straight away.`}
        where={where}
        stops="It ends as soon as you confirm. Orders already placed keep their discount."
        cost="No Peaks are used"
        confirmLabel="Stop offer"
        destructive
        onConfirm={doStop}
        pending={stop.isPending}
      />
    </section>
  );
}

/** Orders and discount given, from the store's own orders. "Not known yet" is never a zero: the api sends null when orders cannot be read or counted exactly. */
export function totalsWords(o: Pick<RunningOffer, "orders" | "discountGivenMinor" | "spendLimitMinor" | "currency">, money: (minor: number, currency: string | null) => string, formatNumber: (n: number) => string): { orders: string; given: string } {
  const orders = o.orders === null ? "Not known yet" : `${formatNumber(o.orders)} ${o.orders === 1 ? "order" : "orders"}`;
  if (o.discountGivenMinor === null) return { orders, given: o.spendLimitMinor === null ? "Not known yet" : `Not known yet, of ${money(o.spendLimitMinor, o.currency)}` };
  const given = money(o.discountGivenMinor, o.currency);
  return { orders, given: o.spendLimitMinor === null ? given : `${given} of ${money(o.spendLimitMinor, o.currency)}` };
}

function Totals({ offer }: { offer: RunningOffer }) {
  const money = useCommerceMoney();
  const { formatNumber } = useLocale();
  const w = totalsWords(offer, (m, c) => money(m, c, { decimals: true }), (n) => formatNumber(n));
  const sp = salesProfitWords(offer, (m, c) => money(m, c, { decimals: true }));
  return (
    <dl data-slot="offer-totals" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <div><dt className="text-micro text-muted-foreground">Orders</dt><dd className="font-semibold">{w.orders}</dd></div>
      <div><dt className="text-micro text-muted-foreground">Discount given</dt><dd className="font-semibold">{w.given}</dd></div>
      <div data-slot="offer-sales"><dt className="text-micro text-muted-foreground">Sales</dt><dd className="font-semibold">{sp.sales}</dd></div>
      <div data-slot="offer-profit">
        <dt className="text-micro text-muted-foreground">Profit after discount</dt>
        <dd className="font-semibold">{sp.profit}</dd>
        {sp.profitNote && <dd className="text-micro font-normal text-muted-foreground">{sp.profitNote}</dd>}
        {sp.overlapNote && <dd data-slot="offer-overlap" className="text-micro font-normal text-muted-foreground">{sp.overlapNote}</dd>}
      </div>
    </dl>
  );
}

function Codes({ codes, sentences }: { codes: OfferCode[]; sentences: string[] }) {
  const [shown, setShown] = useState<string | null>(null);
  if (codes.length === 0) return <p className="text-micro text-muted-foreground">No codes yet. They appear here once the offer is set up in your store.</p>;
  const copy = async (code: string) => {
    if (await copyCode(code)) {
      toast.success(`Copied ${code}`);
      setShown(null);
    } else {
      // no clipboard: show the code as plain text to select by hand
      setShown(code);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <ul aria-label="Codes" className="flex flex-col gap-1.5">
        {codes.map((c) => {
          const st = codeStateWords(c);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-md border bg-muted/40 px-2 py-0.5 font-mono text-micro font-semibold tracking-wide">{c.code}</span>
              <Button size="sm" variant="ghost" aria-label={`Copy ${c.code}`} onClick={() => void copy(c.code)}>Copy</Button>
              <span className="text-micro text-muted-foreground">{channelLabel(c.channel)} · {c.used} of {c.usageLimit} {c.usageLimit === 1 ? "order" : "orders"}{st ? ` · ${st}` : ""}</span>
            </li>
          );
        })}
      </ul>
      {shown && <p role="status" className="text-micro">Your browser would not copy it. Select this code: <b className="select-all font-mono">{shown}</b></p>}
      {sentences.length > 0 && <p className="text-micro text-muted-foreground">{sentences.join(" · ")}</p>}
    </div>
  );
}

function AddCode({ offer, onDone }: { offer: RunningOffer; onDone: () => void }) {
  const add = useAddOfferCode();
  const store = useActiveStore();
  const [channel, setChannel] = useState("");
  const [code, setCode] = useState("");
  const [limit, setLimit] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanCode = code.trim().toUpperCase();
  const codeBad = cleanCode !== "" && !validOwnCode(cleanCode);
  const limitNum = limit.trim() === "" ? undefined : Number(limit);
  const limitBad = limitNum !== undefined && (!Number.isInteger(limitNum) || limitNum < 1);
  const ready = channel !== "" && !codeBad && !limitBad;
  const where = store.store?.shopDomain ? `On ${store.store.shopDomain}` : "On your store";
  const place = channel ? channelLabel(channel) : "";

  const go = () => {
    setError(null);
    add.mutate(
      { campaignId: offer.campaignId, channel, code: cleanCode || undefined, usageLimit: limitNum },
      {
        onSuccess: (answer) => {
          toast.success(addCodeMessage(answer));
          onDone();
        },
        onError: (e) => setError(offerActionFailure(e, "add")),
      },
    );
  };

  return (
    <div data-slot="add-code" className="flex flex-col gap-2 rounded-md border bg-muted/30 px-3 py-2.5">
      <b className="text-sm">Add a code for another place</b>
      <div className="flex flex-col gap-1">
        <span id={`add-ch-${offer.campaignId}`} className="text-sm">Place</span>
        <div role="group" aria-labelledby={`add-ch-${offer.campaignId}`} className="flex flex-wrap gap-1.5">
          {CODE_CHANNELS.map((c) => (
            <Button key={c.key} type="button" size="sm" variant={channel === c.key ? "default" : "outline"} aria-pressed={channel === c.key} onClick={() => setChannel(c.key)}>{c.label}</Button>
          ))}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`add-code-${offer.campaignId}`} className="text-sm font-normal">Your own code (optional)</Label>
          <Input id={`add-code-${offer.campaignId}`} value={code} maxLength={20} autoCapitalize="characters" aria-invalid={codeBad || undefined} onChange={(e) => setCode(e.target.value)} />
          <span className={codeBad ? "text-micro text-destructive-on-tint" : "text-micro text-muted-foreground"}>Capital letters and numbers, 4 to 20 long. Leave it empty and Peakhour picks one.</span>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`add-limit-${offer.campaignId}`} className="text-sm font-normal">Most orders (optional)</Label>
          <Input id={`add-limit-${offer.campaignId}`} inputMode="numeric" value={limit} aria-invalid={limitBad || undefined} onChange={(e) => setLimit(e.target.value)} />
          <span className={limitBad ? "text-micro text-destructive-on-tint" : "text-micro text-muted-foreground"}>A whole number. It comes out of the room left in this offer&apos;s spend limit.</span>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive-on-tint">{error}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <PriceButton size="sm" price={0} disabled={!ready || add.isPending} onClick={() => setConfirming(true)}>{add.isPending ? "Adding…" : "Add code"}</PriceButton>
        <Button size="sm" variant="ghost" disabled={add.isPending} onClick={onDone}>Cancel</Button>
      </div>
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title="Add this code?"
        what={`${cleanCode || "A new code"} for ${place} is added to ${offer.title}. Shoppers who use it get the offer's discount.`}
        where={where}
        stops="It ends with the offer, or when you stop the offer."
        cost="No Peaks are used"
        confirmLabel="Add code"
        onConfirm={go}
        pending={add.isPending}
      />
    </div>
  );
}

/** The one-press add: the next place with no code, its plain code and the most orders it could take, from the room left in the offer's spend limit. Free; it asks first. */
function QuickAddCode({ offer, suggestion }: { offer: RunningOffer; suggestion: NonNullable<OfferCodes["suggestion"]> }) {
  const add = useAddOfferCode();
  const store = useActiveStore();
  const money = useCommerceMoney();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const place = channelLabel(suggestion.channel);
  const room = offer.spendLimitMinor !== null && offer.currency ? ` from the room left in this offer's ${money(offer.spendLimitMinor, offer.currency)}` : "";
  const where = store.store?.shopDomain ? `On ${store.store.shopDomain}` : "On your store";

  const go = () => {
    setError(null);
    add.mutate(
      { campaignId: offer.campaignId, channel: suggestion.channel },
      { onSuccess: (answer) => toast.success(addCodeMessage(answer)), onError: (e) => setError(offerActionFailure(e, "add")) },
    );
  };

  return (
    <div data-slot="quick-add-code" className="flex flex-col gap-1.5 border-t pt-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-col gap-0.5 text-sm">
          <b>Add a code for {place}</b>
          <span className="text-micro text-muted-foreground">{suggestion.code} · up to {suggestion.upToOrders} {suggestion.upToOrders === 1 ? "order" : "orders"}{room}</span>
        </span>
        <PriceButton size="sm" price={0} disabled={add.isPending} aria-label={`Add code for ${place}`} onClick={() => setConfirming(true)}>{add.isPending ? "Adding…" : "Add code"}</PriceButton>
      </div>
      {error && <p role="alert" className="text-sm text-destructive-on-tint">{error}</p>}
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title={`Add a code for ${place}?`}
        what={`${suggestion.code} for ${place} is added to ${offer.title}. Shoppers who use it get the offer's discount.`}
        where={where}
        stops="It ends with the offer, or when you stop the offer."
        cost="No Peaks are used"
        confirmLabel="Add code"
        onConfirm={go}
        pending={add.isPending}
      />
    </div>
  );
}
