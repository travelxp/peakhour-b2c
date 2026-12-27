"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/console/confirm-action";
import { PriceButton } from "@/components/console/price-button";
import { priceLabel } from "@/components/console/price";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useLocale } from "@/hooks/use-locale";
import { useCreateBroadcast, usePreviewBroadcast, useWaOverview, type BroadcastDraft } from "@/hooks/use-wa-marketing";
import { useDismissSuggestion, useMoreIdeas, usePromoLearning, usePromoSuggestions, useSavePromoSettings, useSubmitStarters, useUseSuggestion } from "@/hooks/use-promo-ai";
import { refusalSentence } from "@/lib/api/commerce-console";
import {
  WINDOW_EARLIEST,
  WINDOW_LATEST,
  bandLabel,
  barWidths,
  clashHeadline,
  expectedLine,
  hourInZone,
  hourLabel,
  nextLine,
  promoTag,
  starterStateLabel,
  startersLine,
  windowProblem,
  type PromoAudienceRule,
  type PromoPreviewAnswer,
  type SuggestionItem,
  type SuggestionsAnswer,
} from "@/lib/promo-ai";
import { audienceSentence, leftOutLine, type Audience } from "@/lib/wa-marketing";

/** What "Change something" or a half-finished "Use this" hands to the composer so nothing the merchant (or Peakhour) already wrote is lost. */
export interface PromoPrefill {
  name: string;
  templateName: string;
  language: string;
  bodyParams: string[];
  audience: PromoAudienceRule;
  scheduledFor: string | null;
  suggestion: Pick<SuggestionItem, "id" | "kind" | "angle">;
  zone: string | null;
  /** The offer a promo is about: the create checks it is live. */
  offerCampaignId?: string;
  notice?: string;
}

const field = "block h-9 rounded-md border bg-background px-2 text-sm";

function audienceWords(a: PromoAudienceRule): string {
  switch (a.kind) {
    case "lapsed_buyers":
      return `Bought before, not in the last ${a.days ?? "N"} days`;
    case "not_bought_product":
      return a.days ? `Bought in the last ${a.days} days, never this product` : "Bought before, never this product";
    case "bought_collection":
      return "Bought from this collection";
    default:
      return audienceSentence(a as Audience);
  }
}

/** Commerce › Promo messages, "Peakhour suggests": ONE suggested promo with its reason, reach, time and expected orders, three more ideas, and what past promos taught. Nothing is sent from here without the merchant's confirm. */
export function PromoSuggestions({ blocked, onOpenComposer, onScheduled }: { blocked: string | null; onOpenComposer: (p: PromoPrefill) => void; onScheduled: (id: string) => void }) {
  const q = usePromoSuggestions(true);
  const { formatDate } = useLocale();
  const [openId, setOpenId] = useState<string | null>(null);
  const [moreConfirm, setMoreConfirm] = useState(false);
  const more = useMoreIdeas();
  const morePrice = useCommercePrice("promoIdeas");

  if (q.isPending) return <LoadingState shape="list" label="Looking for this week's promo ideas" />;
  if (q.isError || !q.data) return <ErrorState what="this week's promo ideas" reason="This is a problem reading them, not an empty week. Nothing was sent." onRetry={() => void q.refetch()} />;
  const d = q.data;
  const items = d.items;
  const head = items.find((i) => i.id === openId) ?? items[0];
  const rest = items.filter((i) => i.id !== head?.id);
  // the merchant turned the weekly ideas off: say so and point at the switch, instead of an empty week or a paid button
  if (!d.suggestions) {
    return (
      <section aria-labelledby="peakhour-suggests" className="space-y-3" data-promo-suggests>
        <h2 id="peakhour-suggests" className="text-base font-semibold">Peakhour suggests</h2>
        <p role="status" className="text-sm text-muted-foreground" data-suggestions-off>Weekly suggestions are off. Turn them on with the switch in &ldquo;How Peakhour suggests&rdquo; below, and ideas appear here again. You can still write your own.</p>
      </section>
    );
  }

  function askMore() {
    more.mutate(undefined, {
      onSuccess: (r) => toast.success(`${r.added} more ${r.added === 1 ? "idea" : "ideas"} added below.`),
      onError: (e) => toast.error(`${refusalSentence(e, "We could not find more ideas just now.")} You were not charged.`),
    });
  }

  return (
    <section aria-labelledby="peakhour-suggests" className="space-y-3" data-promo-suggests>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id="peakhour-suggests" className="text-base font-semibold">Peakhour suggests</h2>
        <span className="text-sm text-muted-foreground">{items.length === 0 ? "Nothing this week" : `${items.length} ${items.length === 1 ? "idea" : "ideas"} this week`}</span>
      </div>
      {d.needsZone ? (
        <EmptyState title="Peakhour needs your store's time zone" text="Peakhour does not know your store's time zone yet, so it cannot pick a send time or write dates. Set it in your store settings and this page will fill in." />
      ) : !head ? (
        <EmptyState
          title="Nothing worth sending this week"
          text={d.lastRun?.reason ?? "No holiday is close, no stock is back and no offer is running that is worth a message. Peakhour looks again next week. You can still write your own."}
          action={d.moreAvailable ? (
            <PriceButton size="sm" variant="outline" price={morePrice} disabled={more.isPending || !!blocked} onClick={() => setMoreConfirm(true)}>More ideas</PriceButton>
          ) : undefined}
        />
      ) : (
        <HeadlineCard key={head.id} item={head} d={d} blocked={blocked} onOpenComposer={onOpenComposer} onScheduled={onScheduled} />
      )}
      {rest.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-sm">More ideas</CardTitle><CardDescription>Ranked by expected orders</CardDescription></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {rest.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{i.title}</p>
                    <p className="text-sm text-muted-foreground">{i.reason}{i.reach !== null ? ` · to ${i.reach} ${i.reach === 1 ? "shopper" : "shoppers"}` : ""} · {i.expected ? `${expectedLine(i.expected, i.expectedText)} orders` : i.expectedText}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setOpenId(i.id)}>Open</Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {d.next && <p className="text-sm text-muted-foreground" data-next-moment>{nextLine(d.next, (ymd) => formatDate(`${ymd}T12:00:00`))}</p>}
      {head && d.moreAvailable && (
        <div>
          <PriceButton size="sm" variant="outline" price={morePrice} disabled={more.isPending || !!blocked} onClick={() => setMoreConfirm(true)}>{more.isPending ? "Looking…" : "More ideas"}</PriceButton>
        </div>
      )}
      <ConfirmAction
        open={moreConfirm}
        onOpenChange={setMoreConfirm}
        title="Find more promo ideas?"
        what="Peakhour looks at your store again and adds the next best ideas, each with its reason. Nothing is sent."
        where="This page only"
        stops="You are charged only if ideas come back."
        cost={morePrice}
        confirmLabel={`More ideas ${priceLabel(morePrice)}`.trim()}
        pending={more.isPending}
        onConfirm={askMore}
      />
    </section>
  );
}

function HeadlineCard({ item, d, blocked, onOpenComposer, onScheduled }: { item: SuggestionItem; d: SuggestionsAnswer; blocked: string | null; onOpenComposer: (p: PromoPrefill) => void; onScheduled: (id: string) => void }) {
  const { formatDateTime, formatNumber } = useLocale();
  const [confirm, setConfirm] = useState(false);
  const use = useUseSuggestion();
  const dismiss = useDismissSuggestion();
  const previewM = usePreviewBroadcast();
  const createM = useCreateBroadcast();
  const price = useCommercePrice("promoWrite");
  const starter = d.starters.find((s) => s.kind === item.starter);
  const approved = (starter?.status ?? "").toUpperCase() === "APPROVED";
  const busy = use.isPending || previewM.isPending || createM.isPending;
  // the clock is read once when the card first draws; the page refetches the suggestions every minute
  const [drawnAt] = useState(() => Date.now());
  const suggestedFuture = new Date(item.suggestedAt).getTime() > drawnAt;

  const prefill = (over: Partial<PromoPrefill> & { bodyParams?: string[] }): PromoPrefill => ({
    name: item.title.slice(0, 120),
    // a starter Meta has not approved is not handed over: the composer's list has only approved messages, and would call it "no longer approved"
    templateName: approved ? (starter?.name ?? "") : "",
    language: starter?.language ?? "en",
    bodyParams: approved ? Array.from({ length: starter?.slots ?? 0 }, () => "") : [],
    ...(approved ? {} : { notice: "The starter message for this idea is waiting on Meta's approval, usually within a few hours. Choose another message, or come back when it is approved. Nothing was sent." }),
    audience: item.audience,
    scheduledFor: suggestedFuture ? item.suggestedAt : null,
    suggestion: { id: item.id, kind: item.kind, angle: item.angle },
    zone: d.zone,
    ...(typeof item.about?.offerCampaignId === "string" ? { offerCampaignId: item.about.offerCampaignId } : {}),
    ...over,
  });

  /** Use this: write the message (the one charge), then schedule it. If anything after the writing fails, the composer opens with the words already written, so what was paid for is never lost. */
  async function onUse() {
    let used;
    try {
      used = await use.mutateAsync(item.id);
    } catch (e) {
      toast.error(`${refusalSentence(e, "We could not write that message.")} You were not charged. Nothing was sent.`);
      return;
    }
    // the time the api worked out NOW (a suggestion a few days old never comes back as a time in the past)
    const when = new Date(used.suggestedAt).getTime() > Date.now() ? used.suggestedAt : null;
    // the time the merchant confirmed on the card; when the api's differs, nothing is created: the composer opens with the api's time and says it moved
    const confirmedAt = suggestedFuture ? item.suggestedAt : null;
    const moved = confirmedAt !== null && (when === null || new Date(when).getTime() !== new Date(confirmedAt).getTime());
    const draft: BroadcastDraft = {
      name: used.name,
      templateName: used.templateName,
      language: used.language,
      bodyParams: used.bodyParams,
      audience: used.audience as BroadcastDraft["audience"],
      scheduledFor: when,
      // the hour the api worked out for the store (never the browser's); sending now uses the store's hour now
      promo: promoTag({ suggestion: item, sendHour: when ? used.sendHour : hourInZone(new Date().toISOString(), d.zone ?? "UTC") }),
      ...(used.offerCampaignId ? { offerCampaignId: used.offerCampaignId } : {}),
    };
    const handBack = (why: string) => onOpenComposer(prefill({ name: used.name, templateName: used.templateName, language: used.language, bodyParams: used.bodyParams, scheduledFor: when, audience: used.audience, ...(used.offerCampaignId ? { offerCampaignId: used.offerCampaignId } : {}), notice: `${why} The message is written, so review it here and schedule it. Nothing was sent.` }));
    if (moved) return handBack(`The time moved from ${formatDateTime(confirmedAt!)} to ${when ? formatDateTime(when) : "as soon as your sending hours open"}.`);
    try {
      const p = await previewM.mutateAsync(draft);
      if (p.problems.length > 0) return handBack(p.problems[0]!);
      const r = await createM.mutateAsync({ draft, expectedAudienceSize: p.audienceSize });
      toast.success(`Scheduled for ${r.audienceSize} ${r.audienceSize === 1 ? "shopper" : "shoppers"}${when ? ` on ${formatDateTime(when)}` : ""}. You can cancel it until it starts.`);
      onScheduled(r.id);
    } catch (e) {
      handBack(refusalSentence(e, "We could not schedule it."));
    }
  }

  const reachWords = item.reach === null ? "We could not count this group just now" : `${formatNumber(item.reach)}`;
  return (
    <Card data-suggestion={item.id}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {item.title}
          {approved ? <Badge variant="secondary">Fits an approved message</Badge> : <Badge variant="outline">Waiting for Meta to approve the message</Badge>}
        </CardTitle>
        <CardDescription><b>Why now: </b>{item.reason}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Who</dt><dd className="font-medium">{reachWords}</dd><dd className="text-xs text-muted-foreground">{audienceWords(item.audience)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">When</dt><dd className="font-medium">{formatDateTime(item.suggestedAt)}</dd><dd className="text-xs text-muted-foreground">When your shoppers read most</dd></div>
          <div><dt className="text-xs text-muted-foreground">Expected orders</dt><dd className="font-medium" data-expected>{expectedLine(item.expected, item.expectedText)}</dd><dd className="text-xs text-muted-foreground">{item.expected ? "From your own past promos" : "Only your own promos are used"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Cost</dt><dd className="font-medium">{priceLabel(price).replace("· ", "") || "Peaks to write it"}</dd><dd className="text-xs text-muted-foreground">Meta bills its own fee when it sends</dd></div>
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <PriceButton disabled={busy || !!blocked || !approved || item.reach === null} price={price} onClick={() => setConfirm(true)}>{busy ? "Working…" : "Use this…"}</PriceButton>
          <Button variant="outline" disabled={busy} onClick={() => onOpenComposer(prefill({}))}>Change something</Button>
          <Button variant="ghost" disabled={busy || dismiss.isPending} onClick={() => dismiss.mutate(item.id, { onError: (e) => toast.error(refusalSentence(e, "We could not dismiss that.")) })}>Not this one</Button>
          <span className="text-sm text-muted-foreground">Nothing is sent until you confirm.</span>
        </div>
        {!approved && <p role="status" className="text-sm text-muted-foreground">Meta has not approved the &ldquo;{starter?.label ?? "starter"}&rdquo; message yet, usually within a few hours. You can still change something and write it yourself.</p>}
      </CardContent>
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title={`${suggestedFuture ? "Schedule" : "Send"} for up to ${item.reach ?? 0} ${item.reach === 1 ? "shopper" : "shoppers"}${suggestedFuture ? ` on ${formatDateTime(item.suggestedAt)}` : ""}?`}
        what={`"${item.title}" goes out on WhatsApp ${suggestedFuture ? "then" : "when your sending hours open"}, to shoppers who agreed to hear about offers. Anyone with a cart reminder waiting or over your limit is left out. You can cancel it until it starts.`}
        where="WhatsApp, on your store's number"
        stops="Once it starts sending it cannot be undone."
        cost={price}
        confirmLabel={`${suggestedFuture ? "Schedule" : "Send"} ${priceLabel(price)}`.trim()}
        pending={busy}
        onConfirm={() => void onUse()}
      />
    </Card>
  );
}

/** The composer's insights: reach and expected orders per group, when shoppers read, who is left out, and the sending hours. Reads only. */
export function PromoInsights({ preview, sendLater, onSendLater }: { preview: PromoPreviewAnswer; sendLater: boolean; onSendLater: (v: boolean) => void }) {
  const { formatDateTime, formatNumber } = useLocale();
  // the limit's period, from the same settings the rest of the page reads
  const perDays = useWaOverview().data?.settings.frequencyCap.perDays ?? 3;
  const widths = barWidths(preview.readTimes.bands);
  const c = preview.clash;
  const left = c.overLimit + c.cartReminder;
  const first = preview.groups[0];
  return (
    <div className="space-y-3 rounded-lg border p-3" data-promo-insights>
      {first && (
        <p className="text-sm"><b>Expected orders: </b><span data-expected>{expectedLine(first.expected, first.expectedText)}</span> <span className="text-muted-foreground">(from your own promos only)</span></p>
      )}
      {preview.groups.length > 1 && (
        <ul className="space-y-1 text-sm">
          {preview.groups.map((g, i) => (
            <li key={i} className="flex flex-wrap gap-2"><span className="font-medium">{formatNumber(g.reach)}</span><span>{audienceWords(g.rule)}{i === 0 ? " (your choice)" : ""}</span><span className="text-muted-foreground">{g.expected ? `${expectedLine(g.expected, g.expectedText)} orders` : g.expectedText}</span>{g.leftOut ? <span className="text-muted-foreground">{leftOutLine(g.leftOut)}</span> : null}</li>
          ))}
        </ul>
      )}
      <div>
        <p className="text-sm font-medium">When your shoppers read</p>
        {preview.readTimes.bands.length > 0 && preview.readTimes.basis === "reads" ? (
          <ul className="mt-1 space-y-1" aria-label="Share of reads by time of day">
            {preview.readTimes.bands.map((b, i) => (
              <li key={b.from} className="flex items-center gap-2 text-xs">
                <span className="w-28 shrink-0">{bandLabel(b)}</span>
                <span className="h-2 flex-1 rounded bg-muted"><span className="block h-2 rounded bg-primary" style={{ width: `${widths[i]}%` }} /></span>
                <span className="w-10 text-right">{b.pct}%</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Not enough reads yet to say when your shoppers read. Peakhour suggests {preview.readTimes.suggestedLabel} for now.</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{preview.readTimes.basis === "reads" ? `${formatNumber(preview.readTimes.reads)} times in 90 days that shoppers read your messages or wrote to you. ` : ""}Peakhour sends only between {preview.windowLabel}, store time. Suggested: {formatDateTime(preview.suggestedAt)}.</p>
        {preview.sendAt.waits && preview.sendAt.opensAt && <p role="status" className="text-sm">This time is outside your sending hours, so it waits until {formatDateTime(preview.sendAt.opensAt)}.</p>}
      </div>
      {left > 0 ? (
        <div role="status" className="space-y-1 rounded-md bg-muted/50 p-2 text-sm" data-clash>
          <p className="font-medium">{formatNumber(left)} {left === 1 ? "shopper is" : "shoppers are"} left out for now</p>
          <p className="text-muted-foreground">{clashHeadline(c, perDays)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant={sendLater ? "outline" : "default"} onClick={() => onSendLater(false)} aria-pressed={!sendLater}>Leave them out</Button>
            <Button size="sm" variant={sendLater ? "default" : "outline"} onClick={() => onSendLater(true)} aria-pressed={sendLater}>Send them {c.freeAt ? `on ${formatDateTime(c.freeAt)}` : "later"}</Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nobody is left out by your limit or a waiting cart reminder.</p>
      )}
      {c.otherPromos.length > 0 ? (
        <p role="status" className="text-sm">Another promo is close: {c.otherPromos.map((o) => `${o.name}, ${formatDateTime(o.at)}`).join("; ")}.</p>
      ) : (
        <p className="text-sm text-muted-foreground">No other promo within {perDays} {perDays === 1 ? "day" : "days"}.</p>
      )}
    </div>
  );
}

/** What past promos taught Peakhour. Empty and thin history say so plainly. */
export function PromoLearning() {
  const q = usePromoLearning(true);
  const { formatNumber } = useLocale();
  if (q.isPending) return <LoadingState shape="list" label="Reading what your promos taught" />;
  if (q.isError || !q.data) return <ErrorState what="what your promos taught" reason="This is a problem reading them, not an empty card." onRetry={() => void q.refetch()} />;
  const d = q.data;
  const tone = { learned: "Learned", ok: "Healthy", warn: "Watch", left_out: "Left out" } as const;
  return (
    <Card data-promo-learning>
      <CardHeader>
        <CardTitle className="text-sm">What your promos taught Peakhour</CardTitle>
        <CardDescription>{d.promos > 0 ? `From ${d.promos} ${d.promos === 1 ? "promo" : "promos"} · ${formatNumber(d.messages)} messages` : "Nothing yet. After your first promos finish, what worked shows here."}</CardDescription>
      </CardHeader>
      {d.lessons.length > 0 && (
        <CardContent>
          <ul className="space-y-3">
            {d.lessons.map((l) => (
              <li key={l.key} className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1"><p className="font-medium">{l.title}</p><p className="text-sm">{l.text}</p><p className="text-sm text-muted-foreground">{l.effect}</p></div>
                <Badge variant={l.tone === "warn" ? "destructive" : "secondary"}>{tone[l.tone]}</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

/** How Peakhour suggests promos: the switch, the sending hours (changeable inside 8 am to 10 pm), the limit, and the four starter messages' status. */
export function HowPeakhourSuggests() {
  const q = usePromoSuggestions(true);
  const save = useSavePromoSettings();
  const retry = useSubmitStarters();
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (q.isPending) return <LoadingState shape="list" label="Loading how Peakhour suggests" />;
  if (q.isError || !q.data) return <ErrorState what="how Peakhour suggests promos" onRetry={() => void q.refetch()} />;
  const d = q.data;
  const start = from ?? d.window.startHour;
  const end = to ?? d.window.endHour;
  const hours = Array.from({ length: WINDOW_LATEST - WINDOW_EARLIEST + 1 }, (_, i) => WINDOW_EARLIEST + i);
  const saveHours = () => {
    const p = windowProblem(start, end);
    setProblem(p);
    if (p) return;
    save.mutate({ sendWindow: { startHour: start, endHour: end } }, { onSuccess: () => setEditing(false), onError: (e) => setProblem(`${refusalSentence(e, "We could not save the hours.")} Nothing was changed.`) });
  };
  const missing = d.starters.some((s) => !s.status);
  return (
    <Card data-promo-how>
      <CardHeader><CardTitle className="text-sm">How Peakhour suggests promos</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Switch id="promo-suggest-on" checked={d.suggestions} disabled={save.isPending} onCheckedChange={(v) => save.mutate({ suggestions: v }, { onError: (e) => toast.error(`${refusalSentence(e, "We could not change that.")} Nothing was changed.`) })} aria-label="Weekly suggestions" />
          <Label htmlFor="promo-suggest-on">Weekly suggestions</Label>
          <span className="text-muted-foreground">A few a week at most, only when there is a reason: a holiday ahead, stock back, slow stock with an offer, or a product that earned before. The first ideas each week are free.</span>
        </div>
        <div>
          <p className="font-medium">Sending hours</p>
          {editing ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="win-from">From</label>
              <select id="win-from" className={field} value={start} onChange={(e) => { setFrom(Number(e.target.value)); setProblem(null); }}>{hours.slice(0, -1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select>
              <span>to</span>
              <label className="sr-only" htmlFor="win-to">To</label>
              <select id="win-to" className={field} value={end} onChange={(e) => { setTo(Number(e.target.value)); setProblem(null); }}>{hours.slice(1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select>
              <Button size="sm" onClick={saveHours} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save hours"}</Button>
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setFrom(null); setTo(null); setProblem(null); }}>Cancel</Button>
              {problem && <p role="alert" className="w-full text-destructive">{problem}</p>}
            </div>
          ) : (
            <p><span>{d.windowLabel}, store time.</span> <span className="text-muted-foreground">A promo never goes out outside them, even when you press Send now: it waits. Cart reminders are not limited by them.</span> <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setEditing(true)}>Change</Button></p>
          )}
        </div>
        <div>
          <p className="font-medium">Limit per shopper</p>
          <p className="text-muted-foreground">{d.frequencyCap.max} {d.frequencyCap.max === 1 ? "message" : "messages"} every {d.frequencyCap.perDays} {d.frequencyCap.perDays === 1 ? "day" : "days"}, shared with cart reminders. Cart reminders come first.</p>
        </div>
        <div>
          <p className="font-medium">Approved messages <span className="font-normal text-muted-foreground">· {startersLine(d.starters)}</span></p>
          <ul className="mt-1 space-y-0.5">
            {d.starters.map((s) => {
              const st = starterStateLabel(s.status);
              return (
                <li key={s.kind} className="flex flex-wrap gap-x-2">
                  <span>{s.label}</span>
                  <span className={st.tone === "bad" ? "text-destructive" : "text-muted-foreground"}>{st.label}</span>
                  {st.tone === "bad" && <span className="w-full text-muted-foreground">{s.reason ? `Meta says: ${s.reason}. ` : ""}Change its wording in WhatsApp templates, or ask Meta to review it. Peakhour reads the new status.</span>}
                </li>
              );
            })}
          </ul>
          <p className="text-muted-foreground">Peakhour fills their blanks, so most promos need no new Meta review.</p>
          {missing && <Button size="sm" variant="outline" className="mt-1" disabled={retry.isPending} onClick={() => retry.mutate(undefined, { onError: (e) => toast.error(refusalSentence(e, "We could not send them to Meta just now.")) })}>{retry.isPending ? "Sending…" : "Send them to Meta"}</Button>}
        </div>
      </CardContent>
    </Card>
  );
}
