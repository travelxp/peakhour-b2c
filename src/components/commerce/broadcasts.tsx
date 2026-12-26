"use client";

import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import { toWallInput, wallToInstant } from "@/lib/zoned-time";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/molecules/confirm-dialog";
import Link from "next/link";
import { useMemo } from "react";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StaleBanner } from "@/components/commerce/carts-ac-parts";
import { Toolbar } from "@/components/console/toolbar";
import { PriceButton } from "@/components/console/price-button";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useDeletePromoDraft, usePromoDrafts, useRewritePromo, useSavePromoDraft, useSendPromoTest } from "@/hooks/use-commerce-console";
import { refusalSentence, type PromoDraft } from "@/lib/api/commerce-console";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useLocale } from "@/hooks/use-locale";
import { filterPromos, promoCounts, promoItems, promoKey, rateOf, sentInWindow, type PromoFilter, type PromoItem } from "@/lib/commerce-console";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import { usePromoCollections, usePromoPreview } from "@/hooks/use-promo-ai";
import { alternativeGroups, hourInZone, promoTag, type PromoPreviewAnswer } from "@/lib/promo-ai";
import type { PromoPrefill } from "@/components/commerce/promo-suggestions";
import {
  useBroadcasts,
  useCancelBroadcast,
  useCreateBroadcast,
  usePreviewBroadcast,
  useSaveWaSettings,
  useWaOverview,
  useWaProducts,
  useWaTemplates,
  type BroadcastDraft,
} from "@/hooks/use-wa-marketing";
import {
  AUDIENCE_OPTIONS,
  BROADCAST_INTRO,
  AUDIENCE_CONSENT_LINE,
  FEES_NOTE,
  feeCell,
  countOrDash,
  NOT_UNDOABLE,
  STATUS_LABEL,
  audienceSentence,
  confirmSentence,
  moneyMinor,
  notSentLine,
  readinessCopy,
  resultsLine,
  type AudienceKind,
  type Broadcast,
  type Preview,
  audienceChipLabel,
  previewLeftOutLine,
} from "@/lib/wa-marketing";

// The smart parts load on their own: the page itself stays as light as it was (PROMOAI).
const PromoSuggestions = dynamic(() => import("@/components/commerce/promo-suggestions").then((m) => m.PromoSuggestions), { ssr: false, loading: () => <LoadingState shape="list" label="Looking for this week's promo ideas" /> });
const PromoInsights = dynamic(() => import("@/components/commerce/promo-suggestions").then((m) => m.PromoInsights), { ssr: false });
const PromoLearning = dynamic(() => import("@/components/commerce/promo-suggestions").then((m) => m.PromoLearning), { ssr: false });
const HowPeakhourSuggests = dynamic(() => import("@/components/commerce/promo-suggestions").then((m) => m.HowPeakhourSuggests), { ssr: false });

/** The clock, read when a button is pressed (never while drawing). */
const nowMs = (): number => Date.now();

const field = "block h-9 w-full max-w-md rounded-md border bg-background px-3 text-sm";

/**
 * Commerce › Promo messages (T2). Drafts are never stored: a promo is reviewed (a read that sends nothing), confirmed, then sent or scheduled,
 * so the list holds scheduled, sending and sent promos and the composer is the detail ("New promo", `?new=1`). Sending asks first and states
 * the reach and the Meta fee, marked billed by Meta. Off until the merchant switches promos on.
 */
export function PromosPage() {
  return (
    <CommerceGate name="Promo messages">
      <StoreRequired what="Promo messages"><PromosBody /></StoreRequired>
    </CommerceGate>
  );
}

export function PromosBody() {
  const overview = useWaOverview();
  const list = useBroadcasts();
  const drafts = usePromoDrafts();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const item = params?.get("item") ?? "";
  const composing = params?.get("new") ?? "";
  const oldDraft = params?.get("draft") ?? "";
  // a name handed in by a link (Offers > Campaign ideas > Make a promo): read once, it only names a NEW promo; then it is taken out of the address so a reload or a shared link does not name the next one
  const nameInLink = params?.get("name") ?? "";
  // the composer reads it as it opens and then says so (`onNameRead`), which takes it out of the address: a promo opened later is never named from it
  const dropName = () => {
    const p = new URLSearchParams(params?.toString() ?? "");
    p.delete("name");
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  // a name that no composer will read (another promo is open, or promos are off) does not stay in the address either
  const promosReady = !overview.isPending && !!overview.data;
  const promosOn = overview.data?.settings.broadcasts.enabled === true;
  const opensNew = (params?.get("item") ?? "") === "new" || (!params?.get("item") && !params?.get("draft") && !!params?.get("new"));
  useEffect(() => {
    if (!nameInLink || !promosReady) return;
    if (!opensNew || !promosOn) {
      const p = new URLSearchParams(params?.toString() ?? "");
      p.delete("name");
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [nameInLink, promosReady, opensNew, promosOn, params, router, pathname]);
  const [filter, setFilter] = useState<PromoFilter>("all");
  const [audience, setAudience] = useState("");
  const [q, setQ] = useState("");
  // `gen` numbers the blank composers: each "New promo" after a first save gets its own instance, so it can never write over the draft the last one became.
  const [gen, setGen] = useState(0);
  const [adopted, setAdopted] = useState<{ id: string; key: string } | null>(null);
  // A suggestion handed to the composer ("Change something", or a "Use this" that stopped half way): the composer opens with it, nothing is sent.
  const [prefill, setPrefill] = useState<PromoPrefill | null>(null);
  // Leaving the blank composer (to any promo, or to nothing) ends the suggestion it was opened with; a later "New promo" starts empty. Runs only when the address changes, never when a suggestion is handed over.
  const place = item || (oldDraft ? "draft" : composing ? "new" : "");
  // A hand-off from a suggestion marks the address (`from=suggestion`); any other way in to the blank composer (the header's "Write my own") is the same page without the mark, and ends the suggestion even though the page is the same.
  const mark = params?.get("from") ?? "";
  const [seenPlace, setSeenPlace] = useState(place);
  const [seenMark, setSeenMark] = useState(mark);
  if (place !== seenPlace || mark !== seenMark) {
    setSeenPlace(place);
    setSeenMark(mark);
    if (place !== "new" || (seenMark && !mark)) setPrefill(null);
  }
  const rows = list.data;
  const items = useMemo(() => promoItems(drafts.data, rows), [drafts.data, rows]);
  const counts = useMemo(() => promoCounts(items), [items]);
  const shown = useMemo(() => filterPromos(items, filter, q, audience), [items, filter, q, audience]);

  if (overview.isPending) return <LoadingState shape="split" label="Loading your promo messages" />;
  // ★ error only when there is nothing to show (review 2026-12-25): the status poll shares this read, and a failed refresh keeps the composer and what was typed
  if (!overview.data) return <ErrorState what="your promo messages" reason="Nothing was sent." onRetry={() => void overview.refetch()} />;
  const d = overview.data;
  // Promos need the stop to be off and WhatsApp connected; the cart reminder's template approval is not their concern.
  const banner = d.stopped ? readinessCopy("ready", true) : d.recovery.ready === "no_whatsapp" || d.recovery.ready === "unknown" ? readinessCopy(d.recovery.ready, false) : null;
  const blocked = d.stopped ? "Your emergency stop is on, so a promo cannot be sent." : d.recovery.ready === "no_whatsapp" ? "Connect WhatsApp to send a promo." : d.recovery.ready === "unknown" ? "We couldn't check WhatsApp, so a promo can't be sent right now." : null;
  const enabled = d.settings.broadcasts.enabled;
  // `?item=new` opens the composer in the detail (the header's "New promo"); an old `?new=1` or `?draft=<id>` link still lands in the same place.
  const wanted = item || (oldDraft ? promoKey("draft", oldDraft) : composing ? "new" : null);
  // One write for the address: the old `new` and `draft` keys never outlive the choice made here.
  const goTo = (key: string, fromSuggestion = false) => {
    const p = new URLSearchParams(params?.toString() ?? "");
    p.delete("new");
    p.delete("draft");
    if (fromSuggestion) p.set("from", "suggestion");
    else p.delete("from");
    p.delete("name");
    if (key) p.set("item", key);
    else p.delete("item");
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  // The composer a new promo starts in keeps its instance when its first save turns it into a draft (`adopted`): the same key in the same slot, so nothing the merchant typed or is reading is lost.
  const composer = (key: string, initial: PromoDraft | null, seedName = "") => (
    <Composer
      key={key}
      prefill={initial ? null : prefill}
      ratesAsOf={d.ratesAsOf}
      blocked={blocked}
      initial={initial}
      startName={seedName}
      onNameRead={dropName}
      onSaved={(id) => {
        if (key.startsWith("new-")) {
          setAdopted({ id, key });
          setGen((g) => g + 1);
        }
        // the suggestion this composer opened with has done its job: it must not leak into the next blank one
        setPrefill(null);
        goTo(promoKey("draft", id));
      }}
      onDeleted={() => goTo("")}
      onSent={(id) => { setPrefill(null); goTo(promoKey("promo", id)); }}
    />
  );
  const detail = (it: PromoItem) =>
    it.kind === "draft" ? (
      enabled ? composer(adopted && it.draft.id === adopted.id ? adopted.key : it.key, it.draft) : <DraftOffNote key={it.key} draft={it.draft} onDeleted={() => goTo("")} />
    ) : (
      <PromoDetail key={it.key} b={it.b} currency={d.currency} />
    );
  const fresh = enabled ? composer(prefill ? `new-${gen}-from-${prefill.suggestion.id}` : `new-${gen}`, null, gen === 0 ? nameInLink : "") : <TurnOnNote />;
  // A key the list does not show: a blank composer, the draft a blank composer just became (not listed until the drafts are read again), an item the filter hides (kept mounted, whatever the filter is), or a loader / note.
  const unlisted = (key: string) => {
    if (key === "new") return fresh;
    if (adopted && key === promoKey("draft", adopted.id)) return enabled ? composer(adopted.key, null) : <TurnOnNote />;
    const hidden = items.find((x) => x.key === key);
    return hidden ? detail(hidden) : <UnlistedPromo fetching={drafts.isFetching || list.isFetching} />;
  };
  const listNote = list.isPending ? (
    <LoadingState shape="list" label="Loading your promos" />
  ) : list.isError || !rows ? (
    <ErrorState what="your promos" reason="This is a problem reading them, not an empty list." onRetry={() => void list.refetch()} />
  ) : null;

  return (
    <div className="flex flex-col gap-4" data-broadcasts="ready">
      {overview.isError && <StaleBanner onRetry={() => void overview.refetch()} />}
      <p className="max-w-prose text-sm text-muted-foreground">{BROADCAST_INTRO} {FEES_NOTE}</p>
      {banner && (
        <div role="status" className="rounded-lg border bg-muted/40 p-4">
          <p className="font-medium">{banner.heading}</p>
          <p className="mt-1 text-sm text-muted-foreground">{banner.body}</p>
          {banner.retry && <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void overview.refetch()}>Try again</Button>}
        </div>
      )}
      <SwitchCard on={enabled} />
      {enabled && !blocked && (
        <PromoSuggestions
          blocked={blocked}
          onOpenComposer={(p) => { setPrefill(p); goTo("new", true); }}
          onScheduled={(id) => { setPrefill(null); goTo(promoKey("promo", id)); }}
        />
      )}
      {drafts.isError && <p role="status" className="text-micro text-muted-foreground">We couldn&apos;t read your saved drafts just now, so they are not listed. Reload to try again.</p>}
      <Toolbar
        chips={[
          { key: "all", label: "All", count: rows ? counts.all : "?" },
          { key: "drafts", label: "Drafts", count: drafts.data ? counts.drafts : "?" },
          { key: "scheduled", label: "Scheduled", count: rows ? counts.scheduled : "?" },
          { key: "sent", label: "Sent", count: rows ? counts.sent : "?" },
        ]}
        value={filter}
        onChange={(k) => setFilter(k as PromoFilter)}
        search={{ value: q, onChange: setQ, placeholder: "Search promos…" }}
        moreFilters={
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="promo-audience-filter">Who it goes to</Label>
            <select id="promo-audience-filter" className={field} value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="">Anyone</option>
              {AUDIENCE_OPTIONS.map((o) => (<option key={o.kind} value={o.kind}>{o.label.replace("N days", "… days")}</option>))}
            </select>
          </div>
        }
      />
      {listNote}
      {!wanted && items.length === 0 ? (
        listNote ? null : drafts.isPending ? (
          <LoadingState shape="list" label="Loading your drafts" />
        ) : drafts.isError ? null : (
          <EmptyState title="No promos yet" text="When you send or schedule one, its results appear here." action={enabled ? <Button size="sm" onClick={() => { setPrefill(null); goTo("new"); }}>New promo</Button> : undefined} />
        )
      ) : !wanted && shown.length === 0 ? (
        <EmptyState title="No promos in this view" text="Change the filter or the search to see more." />
      ) : (
        <PromoSplit items={shown} wanted={wanted} detail={detail} unlisted={unlisted} />
      )}
      <SentTable rows={rows ?? []} currency={d.currency} />
      {enabled && (
        <div className="grid gap-4 lg:grid-cols-2">
          <PromoLearning />
          <HowPeakhourSuggests />
        </div>
      )}
      {rows && counts.scheduled === 0 && (
        <EmptyState title="Nothing scheduled" text='Promos you schedule appear here with their send time and reach. Pick "Schedule" on a draft to add one.' />
      )}
    </div>
  );
}

/** The list and its detail. A wanted key that is not listed never falls back to the first row: that would show another promo's composer under the address of the one just made. */
export function PromoSplit({ items, wanted, detail, unlisted }: { items: PromoItem[]; wanted: string | null; detail: (it: PromoItem) => React.ReactNode; unlisted: (key: string) => React.ReactNode }) {
  return (
    <QueueSplit
      listLabel="Promo messages"
      items={items}
      itemKey={(it: PromoItem) => it.key}
      selectedKey={wanted}
      selectFirst={!wanted}
      renderUnlisted={unlisted}
      renderItem={(it: PromoItem) => <PromoRow it={it} />}
      renderDetail={detail}
    />
  );
}

/** A promo the address names that is not in the list: a loader while the lists are being read again (a promo just set up), otherwise a plain note. */
export function UnlistedPromo({ fetching }: { fetching: boolean }) {
  return fetching ? <LoadingState shape="list" label="Opening your promo" /> : <p role="status" className="text-sm text-muted-foreground">That promo is not in this view. Change the filter to see it.</p>;
}

/** A draft while promos are off: it cannot be written or sent, but it can still be deleted. */
function DraftOffNote({ draft, onDeleted }: { draft: PromoDraft; onDeleted: () => void }) {
  const del = useDeletePromoDraft();
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <b className="font-semibold">{draft.name}</b>
      <TurnOnNote />
      <div>
        <ConfirmDialog
          trigger={<Button size="sm" variant="ghost" disabled={del.isPending}>Delete draft</Button>}
          title="Delete this draft?"
          description="The draft is removed. Nothing was sent, so nothing else changes."
          confirmLabel="Delete draft"
          cancelLabel="Keep it"
          variant="destructive"
          onConfirm={() => del.mutate(draft.id, { onSuccess: onDeleted })}
        />
      </div>
      {del.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(del.error, "We could not delete that draft.")}</p>}
    </div>
  );
}

function TurnOnNote() {
  return <p role="status" className="text-sm text-muted-foreground">Turn promos on above to write, schedule or send one.</p>;
}

export function PromoRow({ it }: { it: PromoItem }) {
  const { formatNumber, formatDate } = useLocale();
  if (it.kind === "draft") {
    const x = it.draft;
    return (
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2"><b className="line-clamp-1 font-semibold">{x.name}</b><span className="ml-auto text-micro text-muted-foreground">Draft</span></span>
        <span className="block text-micro text-muted-foreground">{audienceSentence(x.audience as Broadcast["audience"])} · nothing sent</span>
      </span>
    );
  }
  const b = it.b;
  const when = b.status === "scheduled" ? formatDate(b.scheduledFor, { day: "numeric", month: "short" }) : b.startedAt ? formatDate(b.startedAt, { day: "numeric", month: "short" }) : STATUS_LABEL[b.status];
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline gap-2"><b className="line-clamp-1 font-semibold">{b.name}</b><span className="ml-auto whitespace-nowrap text-micro text-muted-foreground">{b.status === "scheduled" ? `Scheduled · ${when}` : b.status === "sending" ? `Sending · ${when}` : b.status === "cancelled" ? "Cancelled" : when}</span></span>
      <span className="block text-micro text-muted-foreground">
        {b.counts.sent > 0
          ? `Sent to ${formatNumber(b.counts.sent)} · ${b.counts.attributedOrders} ${b.counts.attributedOrders === 1 ? "order" : "orders"} within 7 days`
          : `${audienceSentence(b.audience)} · ${formatNumber(b.audienceSize)} ${b.audienceSize === 1 ? "shopper" : "shoppers"}`}
      </span>
    </span>
  );
}

function PromoDetail({ b, currency }: { b: Broadcast; currency: string | null }) {
  const { formatNumber } = useLocale();
  const cancel = useCancelBroadcast();
  return (
    <>
      <BroadcastRow b={b} currency={currency} busy={cancel.isPending} onCancel={() => { cancel.reset(); cancel.mutate(b.id); }} />
      {(b.feeEstimate || b.estimate) && <p className="text-micro text-muted-foreground">Meta fee, {feeCell(b, (m, c) => moneyMinor(m, c, formatNumber))} (an estimate), billed by Meta to your WhatsApp account. No Peaks are used.</p>}
      {cancel.isError && <p role="alert" className="text-sm text-destructive">{cancel.error instanceof Error ? cancel.error.message : "We could not cancel that."}</p>}
    </>
  );
}

export function SentTable({ rows, currency }: { rows: Broadcast[]; currency: string | null }) {
  const { formatNumber, formatDate } = useLocale();
  const everSent = rows.some((b) => b.status === "sending" || b.status === "sent");
  // The clock is read again whenever the rows change (they refresh while a promo is going out), so a promo that has aged out of the window leaves the table.
  const sent = useMemo(() => {
    const now = new Date();
    return rows.filter((b) => sentInWindow(b, now));
  }, [rows]);
  if (!everSent) return null;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-2"><h2 className="font-display text-[0.9375rem] font-semibold">Sent</h2><span className="ml-auto text-sm text-muted-foreground">last {COMMERCE_WINDOW_DAYS} days · orders counted within 7 days of the message</span></div>
      {sent.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">Nothing was sent in the last {COMMERCE_WINDOW_DAYS} days. Older promos are in the list above.</p>
      ) : (
        <BreakdownTable
          caption="Sent promos"
          rowKey={(b: Broadcast) => b.id}
          rows={sent}
          columns={[
            { key: "name", header: "Promo", render: (b: Broadcast) => b.name },
            { key: "when", header: "Sent", render: (b: Broadcast) => `${formatDate(b.startedAt ?? b.scheduledFor, { day: "numeric", month: "short" })} · to ${formatNumber(b.counts.sent)}`, sortValue: (b: Broadcast) => b.startedAt ?? b.scheduledFor },
            { key: "delivered", header: "Delivered", numeric: true, render: (b: Broadcast) => rateOf(b.counts.delivered, b.counts.sent), sortValue: (b: Broadcast) => (b.counts.sent ? b.counts.delivered / b.counts.sent : -1) },
            { key: "read", header: "Read", numeric: true, render: (b: Broadcast) => rateOf(b.counts.read, b.counts.sent), sortValue: (b: Broadcast) => (b.counts.sent ? b.counts.read / b.counts.sent : -1) },
            { key: "replied", header: "Replied", numeric: true, render: (b: Broadcast) => rateOf(b.counts.replied, b.counts.sent), sortValue: (b: Broadcast) => (b.counts.sent ? b.counts.replied / b.counts.sent : -1) },
            { key: "orders", header: "Orders within 7 days", numeric: true, render: (b: Broadcast) => `${b.counts.attributedOrders}${b.counts.attributedMinor > 0 && currency ? ` · ${moneyMinor(b.counts.attributedMinor, currency, formatNumber)}` : ""}`, sortValue: (b: Broadcast) => b.counts.attributedOrders },
            { key: "failed", header: "Failed", numeric: true, render: (b: Broadcast) => formatNumber(b.counts.failed), sortValue: (b: Broadcast) => b.counts.failed },
            { key: "optedOut", header: "Opted out", numeric: true, render: (b: Broadcast) => countOrDash(b.counts.optedOut, formatNumber), sortValue: (b: Broadcast) => b.counts.optedOut ?? -1 },
            { key: "fee", header: "Meta fee", numeric: true, render: (b: Broadcast) => {
              const fee = feeCell(b, (m, c) => moneyMinor(m, c, formatNumber));
              return fee === "?" ? fee : <>{fee} <span className="text-micro text-muted-foreground">estimate</span></>;
            }, sortValue: (b: Broadcast) => b.feeEstimate?.minor ?? b.estimate?.totalMinor ?? -1 },
          ]}
        />
      )}
    </section>
  );
}

function SwitchCard({ on }: { on: boolean }) {
  const save = useSaveWaSettings();
  // The value the merchant chose stays on screen until the refetch confirms it, so it does not flick back and look unsaved.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const apply = (v: boolean) => { setChosen(v); save.mutate({ broadcasts: { enabled: v } }, { onError: () => setChosen(null) }); };
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3 pt-6">
        <Switch id="bc-enabled" checked={chosen ?? on} disabled={save.isPending} onCheckedChange={(v) => (v ? apply(true) : setConfirmOff(true))} />
        <Label htmlFor="bc-enabled">Allow promo messages</Label>
        <span className="text-sm text-muted-foreground">Off until you turn it on. Only shoppers who opted in are ever messaged, and each can reply STOP.</span>
        {save.isError && <span role="alert" className="text-sm text-destructive">We could not save that. Nothing was changed.</span>}
      </CardContent>
      <ConfirmAction
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title="Turn off promo messages?"
        what="You will not be able to send or schedule a promo until you turn this back on. Promos already scheduled are not cancelled."
        where="WhatsApp, on your store's number"
        stops="Off until you turn it on again here."
        cost="No Peaks are used"
        confirmLabel="Turn off"
        destructive
        onConfirm={() => apply(false)}
      />
    </Card>
  );
}

export function Composer({ ratesAsOf, blocked, initial, prefill = null, startName = "", onNameRead, onSaved, onDeleted, onSent }: { ratesAsOf: string; blocked: string | null; initial: PromoDraft | null; prefill?: PromoPrefill | null; startName?: string; onNameRead?: () => void; onSaved: (id: string) => void; onDeleted: () => void; onSent: (id: string) => void }) {
  const { formatNumber, formatDateTime } = useLocale();
  const templates = useWaTemplates(true);
  // What the composer starts from: a saved draft, or a suggestion handed over (never both).
  const seed = initial ?? prefill;
  // What produced this promo, copied on mount: the prefill prop becomes null once the draft is saved and read again, and the tag and offer must outlive that.
  const [suggestion] = useState<{ id: string; kind: string; angle: string } | null>(() => prefill?.suggestion ?? (initial?.promo?.suggestionId ? { id: initial.promo.suggestionId, kind: initial.promo.kind, angle: initial.promo.angle } : null));
  const [offerCampaignId] = useState<string | undefined>(() => prefill?.offerCampaignId ?? initial?.offerCampaignId ?? undefined);
  const [storeZone] = useState<string | null>(() => prefill?.zone ?? null);
  // TZONE: the send hour is read on the business zone (the store's own when the suggestion names it), never a held UTC; with neither known the promo waits
  const zoneState = useBusinessZoneState();
  const sendZone = storeZone ?? zoneState.zone;
  const [name, setName] = useState(seed?.name ?? startName);
  // the name from a link is read once, as the composer opens
  useEffect(() => {
    if (startName && !seed) onNameRead?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [tpl, setTpl] = useState(seed && seed.templateName ? `${seed.templateName}|${seed.language}` : "");
  const [params, setParams] = useState<string[]>(seed?.bodyParams ?? []);
  const [kind, setKind] = useState<AudienceKind>((seed?.audience.kind as AudienceKind | undefined) ?? "all_opted_in");
  const seededNbp = seed?.audience.kind === "not_bought_product";
  const [daysText, setDaysText] = useState(seededNbp ? "30" : String(seed?.audience.days ?? 30));
  // "Never bought a product" means bought ever unless the merchant limits it: empty sends no days; a seed with days keeps them.
  const [nbDays, setNbDays] = useState(seededNbp && seed?.audience.days ? String(seed.audience.days) : "");
  const [productQ, setProductQ] = useState("");
  const [productId, setProductId] = useState(seed?.audience.sourceProductId ?? "");
  const [collectionId, setCollectionId] = useState(seed?.audience.collectionId ?? "");
  const [when, setWhen] = useState<"now" | "later">(seed?.scheduledFor ? "later" : "now");
  // ★THE SEND TIME IS A WALL TIME ON THE BUSINESS ZONE (never the browser's): what the person typed is held as typed, and a saved time is shown on that zone once it is known
  const [typedAt, setAt] = useState<string | null>(null);
  // the seed is copied on mount (the prefill prop goes null once the draft is saved and read again)
  const [seedAt] = useState<string | null>(() => seed?.scheduledFor ?? null);
  const at = typedAt ?? (seedAt && sendZone && !Number.isNaN(new Date(seedAt).getTime()) ? toWallInput(new Date(seedAt), sendZone) : "");
  const [sendLater, setSendLater] = useState(false);
  const [insights, setInsights] = useState<PromoPreviewAnswer | null>(null);
  const insightsM = usePromoPreview();
  const [draftId, setDraftId] = useState(initial?.id ?? "");
  const saveDraft = useSavePromoDraft();
  const deleteDraft = useDeletePromoDraft();
  const [rewriting, setRewriting] = useState(false);
  const sendTest = useSendPromoTest();
  const rewrite = useRewritePromo();
  const rewritePrice = useCommercePrice("promoRewrite");
  const [preview, setPreview] = useState<{ draft: BroadcastDraft; value: Preview } | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  // What the form says right now. A reach read that comes back after the form changed describes a group that is no longer on screen, so it is dropped.
  const formSig = JSON.stringify([name, tpl, params, kind, daysText, nbDays, productId, collectionId, when, at, sendLater]);
  const sigRef = useRef(formSig);
  useEffect(() => {
    sigRef.current = formSig;
  }, [formSig]);
  // Everything but the "send them later" choice: when any of it changes, the reach read and the "send later" choice made on it describe a form that is gone.
  const fieldSig = JSON.stringify([name, tpl, params, kind, daysText, nbDays, productId, collectionId, when, at]);
  const [seenSig, setSeenSig] = useState(fieldSig);
  if (seenSig !== fieldSig) {
    setSeenSig(fieldSig);
    setInsights(null);
    setSendLater(false);
  }
  const products = useWaProducts(productQ, kind === "bought_product" || kind === "not_bought_product");
  const collections = usePromoCollections(kind === "bought_collection");
  const previewM = usePreviewBroadcast();
  const createM = useCreateBroadcast();

  const list = templates.data?.templates ?? [];
  const chosen = list.find((t) => `${t.name}|${t.language}` === tpl);
  // Only a list that loaded WITHOUT error and lacks the template means it is no longer approved. A failed or empty read (a refetch, a soft error) says nothing about approval: the read-error lines above show, and, as before, the server re-checks the template when the promo is created.
  // A suggestion hands over the starter message with empty blanks: the blanks are as many as the message has.
  // Only a hand-off (no values yet) or a longer message changes the blanks; a reopened draft keeps what was saved, and values a shorter message has no place for are named, not dropped silently.
  const [slotNote, setSlotNote] = useState<string | null>(null);
  if (chosen && params.length !== chosen.slots) {
    if (params.length > chosen.slots) {
      const lost = params.slice(chosen.slots).filter((p) => p.trim());
      if (lost.length > 0) setSlotNote(`This message now has ${chosen.slots} ${chosen.slots === 1 ? "blank" : "blanks"}, so ${lost.length === 1 ? "one saved value was" : `${lost.length} saved values were`} left out: ${lost.map((p) => `"${p}"`).join(", ")}. Check the message before you send.`);
    }
    setParams(Array.from({ length: chosen.slots }, (_, i) => params[i] ?? ""));
  }
  const noLongerApproved = !!templates.data && !templates.data.error && !!tpl && !chosen;
  const sendReady = !noLongerApproved;

  function pickTemplate(v: string) {
    setTpl(v);
    setPreview(null);
    const t = list.find((x) => `${x.name}|${x.language}` === v);
    setParams(t ? Array.from({ length: t.slots }, () => "") : []);
  }

  function draft(): BroadcastDraft | string {
    if (!name.trim()) return "Give the promo a name.";
    if (!chosen) return "Choose a template.";
    const audience: BroadcastDraft["audience"] =
      kind === "purchased_recent" || kind === "lapsed_buyers" ? { kind, days: Number(daysText) } : kind === "not_bought_product" ? { kind, sourceProductId: productId, ...(nbDays.trim() ? { days: Number(nbDays) } : {}) } : kind === "bought_product" ? { kind, sourceProductId: productId } : kind === "bought_collection" ? { kind, collectionId } : { kind };
    if ((kind === "purchased_recent" || kind === "lapsed_buyers" || (kind === "not_bought_product" && nbDays.trim() !== "")) && (!Number.isInteger(audience.days) || audience.days! < 1 || audience.days! > 365)) return "Choose how many days back, from 1 to 365.";
    if ((kind === "bought_product" || kind === "not_bought_product") && !productId) return "Choose the product.";
    if (kind === "bought_collection" && !collectionId) return "Choose the collection.";
    let scheduledFor: string | null = null;
    if (when === "later") {
      if (!sendZone) return "Choose your business time zone in Settings before you pick a send time.";
      const iso = at ? wallToInstant(at, sendZone) : null;
      if (!iso) return "Choose when to send it.";
      if (new Date(iso).getTime() < nowMs()) return "Choose a time that has not passed.";
      scheduledFor = iso;
    }
    // PROMOAI: tagged with what produced it and the hour it is set to go, so the learning card can compare promos. A promo written from nothing is "own".
    // with no zone known the promo goes WITHOUT the send-hour tag (the api takes the tag whole or not at all): a missing tag is better than one on a guessed clock
    const sendHour = sendZone ? hourInZone(scheduledFor ?? new Date().toISOString(), sendZone) : null; // TZONE: the business zone, never the browser's
    return { name: name.trim(), templateName: chosen.name, language: chosen.language, bodyParams: params, audience, scheduledFor, ...(sendHour !== null ? { promo: promoTag({ suggestion: suggestion as Parameters<typeof promoTag>[0]["suggestion"], sendHour }) } : {}), ...(sendLater ? { sendLater: true } : {}), ...(offerCampaignId ? { offerCampaignId } : {}) };
  }

  /** Saves what is on screen as a draft. A draft needs only a name and a template; it is never sent from here. */
  function onSaveDraft() {
    setNotice(null);
    if (!name.trim() || !chosen) return setNotice({ tone: "bad", text: "Give the promo a name and choose a template to save a draft. Nothing was sent." });
    // The audience is saved as chosen. A group that cannot be saved as it is (no product, days out of range) is said so; it is never turned into another group.
    if ((kind === "bought_product" || kind === "not_bought_product") && !productId) return setNotice({ tone: "bad", text: "Choose the product to save this draft. Nothing was sent." });
    if (kind === "bought_collection" && !collectionId) return setNotice({ tone: "bad", text: "Choose the collection to save this draft. Nothing was sent." });
    const days = Number(daysText);
    if ((kind === "purchased_recent" || kind === "lapsed_buyers") && (!Number.isInteger(days) || days < 1 || days > 365)) return setNotice({ tone: "bad", text: "Choose how many days back, from 1 to 365, to save this draft. Nothing was sent." });
    const nbd = Number(nbDays);
    if (kind === "not_bought_product" && nbDays.trim() !== "" && (!Number.isInteger(nbd) || nbd < 1 || nbd > 365)) return setNotice({ tone: "bad", text: "Choose how many days back, from 1 to 365, or leave it empty for everyone who ever bought. Nothing was sent." });
    const audience: PromoDraft["audience"] = kind === "purchased_recent" || kind === "lapsed_buyers" ? { kind, days } : kind === "bought_product" || kind === "not_bought_product" ? { kind, sourceProductId: productId, ...(kind === "not_bought_product" && nbDays.trim() ? { days: nbd } : {}) } : kind === "bought_collection" ? { kind, collectionId } : { kind };
    saveDraft.mutate(
      { ...(draftId ? { id: draftId } : {}), name: name.trim(), templateName: chosen.name, language: chosen.language, bodyParams: params, audience, scheduledFor: when === "later" && at && sendZone ? (wallToInstant(at, sendZone) ?? null) : null, ...(suggestion ? { promo: { suggestionId: suggestion.id, kind: suggestion.kind, angle: suggestion.angle } } : {}), ...(offerCampaignId ? { offerCampaignId } : {}) },
      {
        onSuccess: (d) => {
          setDraftId(d.id);
          setNotice({ tone: "ok", text: "Draft saved. Nothing was sent." });
          onSaved(d.id);
        },
        onError: (e) => setNotice({ tone: "bad", text: `${refusalSentence(e, "We could not save that draft.")} Nothing was sent.` }),
      },
    );
  }

  function onTest() {
    setNotice(null);
    if (!chosen) return setNotice({ tone: "bad", text: "Choose a template first. Nothing was sent." });
    sendTest.mutate(
      { templateName: chosen.name, language: chosen.language, bodyParams: params },
      {
        onSuccess: (r) => setNotice({ tone: "ok", text: `A test was sent to your own WhatsApp number (${r.to}). Nobody else received anything.` }),
        onError: (e) => setNotice({ tone: "bad", text: `${refusalSentence(e, "We could not send the test.")} Nothing was sent to shoppers.` }),
      },
    );
  }

  function onRewrite() {
    setNotice(null);
    // never asks, or charges, without a price on the screen
    if (!chosen || chosen.slots === 0 || rewritePrice === undefined) return;
    rewrite.mutate(
      { templateBody: chosen.body, bodyParams: params },
      {
        onSuccess: (next) => {
          setPreview(null);
          setParams(next);
          setNotice({ tone: "ok", text: "The values were rewritten. Read them before you send; nothing was sent." });
        },
        onError: (e) => setNotice({ tone: "bad", text: `${refusalSentence(e, "We could not rewrite that.")} You were not charged.` }),
      },
    );
  }

  /** Reads who it reaches and what Meta would charge (sends nothing). Returns what it read, or null when it could not. */
  async function onReview(): Promise<Preview | null> {
    setNotice(null);
    const d = draft();
    if (typeof d === "string") {
      setNotice({ tone: "bad", text: `${d} Nothing was sent.` });
      return null;
    }
    const before = sigRef.current;
    setInsights(null);
    try {
      const value = await previewM.mutateAsync(d);
      if (sigRef.current !== before) return null;
      setPreview({ draft: d, value });
      // The insights are a second, free read (reach per group, when shoppers read, who is left out). If it fails the review still stands; the page says so.
      insightsM.mutate({ audiences: [d.audience, ...alternativeGroups(d.audience)], kind: d.promo?.kind ?? "own", sendAt: d.scheduledFor }, { onSuccess: (a) => { if (sigRef.current !== before) return; setInsights(a); if (a.clash.overLimit + a.clash.cartReminder === 0) setSendLater(false); }, onError: () => setInsights(null) });
      return value;
    } catch (err) {
      if (sigRef.current !== before) return null;
      setPreview(null);
      setNotice({ tone: "bad", text: `${err instanceof Error ? err.message : "We could not prepare that."} Nothing was sent.` });
      return null;
    }
  }

  /** "Send…" / "Schedule…": read the reach first, then ask. Nothing is sent until the question is answered. */
  async function onSendPressed() {
    const value = await onReview();
    if (value && value.problems.length === 0 && !noLongerApproved) setConfirming(true);
  }

  async function onConfirm() {
    // One request at a time: the dialog closes on confirm, and a send cannot be undone.
    if (!preview || createM.isPending || blocked || !sendReady) return;
    // The time was checked at Review; the page may have sat open since.
    if (preview.draft.scheduledFor && new Date(preview.draft.scheduledFor).getTime() < Date.now()) {
      setNotice({ tone: "bad", text: "That time has passed. Choose a new time and review again. Nothing was sent." });
      setPreview(null);
      return;
    }
    try {
      const r = await createM.mutateAsync({ draft: preview.draft, expectedAudienceSize: preview.value.audienceSize, ...(draftId ? { draftId } : {}) });
      // The detail moves to the new promo below, so the answer is a toast: this form is gone by the time it would be read.
      toast.success(r.duplicate ? "That promo was already set up. Nothing new was sent." : `Done. The promo is set up for ${r.audienceSize} ${r.audienceSize === 1 ? "shopper" : "shoppers"} and will start ${preview.draft.scheduledFor ? "at the time you chose" : "shortly"}.`);
      // The api says whether it removed the draft this was written from. When it could not, the draft is still sendable: say so (the lists are read again either way).
      if (r.draftRemoved === false) toast.warning("The promo is set up, but its draft could not be removed. Delete the draft so it is not sent a second time.");
      setPreview(null);
      // The promo now lives in the list; the detail moves to it. The api removed the draft this was written from in the same call.
      onSent(r.id);
    } catch (err) {
      // A 409 (the group changed) and any other refusal both say nothing was sent; show the group again.
      setNotice({ tone: "bad", text: err instanceof Error ? err.message : "We could not set that promo up. Nothing was sent." });
      setPreview(null);
    }
  }

  // The message as the shopper will read it: the template's own words with the values dropped in.
  const readable = chosen ? chosen.body.replace(/\{\{(\d+)\}\}/g, (m, n: string) => (params[Number(n) - 1]?.trim() ? params[Number(n) - 1]! : m)).split("{{first_name}}").join("{first name}") : "";
  const whenPrimary = when === "later" ? "Schedule…" : "Send…";
  const priceWords = preview?.value.estimate ? ` · about ${moneyMinor(preview.value.estimate.totalMinor, preview.value.estimate.currency, formatNumber)} billed by Meta` : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {name.trim() || initial?.name || "New promo"}
          {chosen && <Badge variant="secondary" data-approved="meta">Message approved by Meta</Badge>}
        </CardTitle>
        <CardDescription>Nothing is sent until you press Send and confirm.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {templates.isPending && <Skeleton className="h-9 w-64" />}
        {templates.isError && <p role="alert" className="text-sm text-destructive">We could not read your templates from Meta just now. Try again in a moment.</p>}
        {templates.data?.error && <p role="status" className="text-sm text-muted-foreground">{templates.data.error}</p>}
        {templates.data && !templates.data.error && list.length === 0 && (
          <p className="text-sm text-muted-foreground">You have no marketing templates approved by Meta yet. Create one under WhatsApp templates, and once Meta approves it, it appears here.</p>
        )}
        <div className="space-y-1">
          <Label htmlFor="bc-name">Name (only you see it)</Label>
          <Input id="bc-name" className="max-w-md" value={name} maxLength={120} onChange={(e) => { setPreview(null); setName(e.target.value); }} />
        </div>
        <div className="space-y-1">
          <span id="bc-audience-label" className="text-sm font-medium">Who gets it</span>
          <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby="bc-audience-label" className="flex-wrap" value={kind} onValueChange={(v) => { if (v) { setKind(v as AudienceKind); setPreview(null); } }}>
            {AUDIENCE_OPTIONS.map((o) => (
              <ToggleGroupItem key={o.kind} value={o.kind} data-audience={o.kind} className="rounded-full px-3">{audienceChipLabel(o, o.kind === "not_bought_product" ? nbDays : daysText)}</ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{kind === "not_bought_product" && nbDays.trim() ? `Opted-in shoppers who bought from you in the last ${nbDays.trim()} days but never the product you choose.` : AUDIENCE_OPTIONS.find((o) => o.kind === kind)?.help}</p>
          <p className="text-xs text-muted-foreground">{AUDIENCE_CONSENT_LINE}</p>
        </div>
        {(kind === "purchased_recent" || kind === "lapsed_buyers" || kind === "not_bought_product") && (
          <div className="space-y-1">
            <Label htmlFor="bc-days">{kind === "not_bought_product" ? "Days back (optional)" : "Days back"}</Label>
            <Input id="bc-days" className="w-28" inputMode="numeric" value={kind === "not_bought_product" ? nbDays : daysText} placeholder={kind === "not_bought_product" ? "Ever" : undefined} onChange={(e) => { setPreview(null); if (kind === "not_bought_product") setNbDays(e.target.value); else setDaysText(e.target.value); }} />
          </div>
        )}
        {(kind === "bought_product" || kind === "not_bought_product") && (
          <div className="space-y-1">
            <Label htmlFor="bc-product-q">Find the product</Label>
            <Input id="bc-product-q" className="max-w-md" value={productQ} onChange={(e) => { setProductQ(e.target.value); setProductId(""); setPreview(null); }} />
            <select aria-label="Product" className={field} value={productId} onChange={(e) => { setPreview(null); setProductId(e.target.value); }}>
              <option value="">Choose a product</option>
              {productId && !(products.data ?? []).some((p) => p.sourceProductId === productId) && <option value={productId}>The suggested product</option>}
              {(products.data ?? []).map((p) => (
                <option key={p.sourceProductId} value={p.sourceProductId}>{p.title}</option>
              ))}
            </select>
          </div>
        )}
        {kind === "bought_collection" && (
          <div className="space-y-1" data-collection-picker>
            <Label htmlFor="bc-collection">Collection</Label>
            {collections.isPending ? (
              <p role="status" className="text-sm text-muted-foreground">Loading your collections…</p>
            ) : collections.isError ? (
              <p role="alert" className="text-sm text-destructive">We could not read your collections just now. Nothing was changed.</p>
            ) : (collections.data?.collections ?? []).length === 0 && !collectionId ? (
              <p role="status" className="text-sm text-muted-foreground">Collections appear after your next catalogue sync.</p>
            ) : (
              <select id="bc-collection" className={field} value={collectionId} onChange={(e) => { setPreview(null); setCollectionId(e.target.value); }}>
                <option value="">Choose a collection</option>
                {collectionId && !(collections.data?.collections ?? []).some((x) => x.id === collectionId) && <option value={collectionId}>The suggested collection</option>}
                {(collections.data?.collections ?? []).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
              </select>
            )}
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="bc-template">Message</Label>
          <select id="bc-template" className={field} value={tpl} onChange={(e) => pickTemplate(e.target.value)}>
            <option value="">Choose an approved marketing template</option>
            {list.map((t) => (
              <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>
            ))}
          </select>
          {chosen && <p className="max-w-xl whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm" data-message-text>{readable}</p>}
        </div>
        {chosen && chosen.slots > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{'Fill in the values. Everyone gets the same text, except {{first_name}}, which becomes each shopper\'s first name (or "there" when it is not known).'}</p>
            {params.map((p, i) => (
              <div key={i} className="space-y-1">
                <Label htmlFor={`bc-p${i}`}>{`Value for {{${i + 1}}}`}</Label>
                <Input id={`bc-p${i}`} className="max-w-md" value={p} onChange={(e) => { setPreview(null); setParams(params.map((x, j) => (j === i ? e.target.value : x))); }} />
              </div>
            ))}
          </div>
        )}
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">When</legend>
          <label className="mr-4 text-sm"><input type="radio" name="bc-when" checked={when === "now"} onChange={() => { setWhen("now"); setPreview(null); }} /> Send now</label>
          <label className="text-sm"><input type="radio" name="bc-when" checked={when === "later"} onChange={() => { setWhen("later"); setPreview(null); }} /> Schedule</label>
          {when === "later" && !sendZone && <ZoneGateNote zone={zoneState} />}
          {when === "later" && <Input aria-label="Send at" type="datetime-local" className="mt-1 max-w-xs" disabled={!sendZone} value={at} onChange={(e) => { setAt(e.target.value); setPreview(null); }} />}
        </fieldset>
        {preview ? (
          <div className="space-y-1 rounded-lg border p-3" data-broadcast-review>
            <p className="font-medium">Reaches {preview.value.audienceSize} {preview.value.audienceSize === 1 ? "shopper" : "shoppers"}{priceWords}</p>
            <p className="text-sm text-muted-foreground">Meta charges per message delivered. {previewLeftOutLine(preview.value)} {preview.value.estimateLine} Rates as of {ratesAsOf}.</p>
            {preview.value.problems.length > 0 && (
              <ul role="alert" className="list-disc pl-5 text-sm text-destructive">
                {preview.value.problems.map((p) => (<li key={p}>{p}</li>))}
              </ul>
            )}
            {preview.value.problems.length === 0 && noLongerApproved && <p role="status" className="text-sm text-muted-foreground">Meta no longer lists this template as approved, so it cannot be sent.</p>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Press &ldquo;Check who it reaches&rdquo; to see how many shoppers get it and what Meta would bill. Nothing is sent.</p>
        )}
        {preview && insights && <PromoInsights preview={insights} sendLater={sendLater} onSendLater={(v) => { if (v === sendLater) return; setSendLater(v); setPreview(null); setInsights(null); }} />}
        {preview && !insights && insightsM.isError && <p role="status" className="text-sm text-muted-foreground">We could not read when your shoppers read or who is left out just now. The count above still stands.</p>}
        <div className="space-y-0.5 text-sm" data-rewrite-note>
          <p className="font-medium">Rewriting sends it back to Meta</p>
          <p className="text-muted-foreground">
            Rewrite with Peakhour changes only the values you fill in, so the message Meta approved stays approved. New wording is a new template, which Meta approves again, usually within a few hours; send waits until it does.{" "}
            <Link className="underline" href="/dashboard/content/whatsapp/templates">WhatsApp templates</Link>
          </p>
        </div>
        {prefill?.notice && <p role="status" className="text-sm">{prefill.notice}</p>}
        {slotNote && <p role="status" className="text-sm" data-slot-note>{slotNote}</p>}
        {notice && <p role={notice.tone === "bad" ? "alert" : "status"} className={notice.tone === "bad" ? "text-sm text-destructive" : "text-sm"}>{notice.text}</p>}
        {blocked && <p role="status" className="text-sm text-muted-foreground">{blocked}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {chosen && chosen.slots > 0 && (
            <PriceButton type="button" size="sm" variant="outline" price={rewritePrice} disabled={rewrite.isPending || rewritePrice === undefined || params.every((p) => !p.trim())} onClick={() => setRewriting(true)}>
              {rewrite.isPending ? "Rewriting…" : "Rewrite with Peakhour"}
            </PriceButton>
          )}
          {chosen && chosen.slots > 0 && rewritePrice === undefined && (
            <span role="status" className="text-micro text-muted-foreground">Price could not be read</span>
          )}
          <Button variant="outline" size="sm" onClick={onTest} disabled={sendTest.isPending || !!blocked}>{sendTest.isPending ? "Sending…" : "Send a test to me"} <span className="font-normal opacity-75">· free</span></Button>
          <Button variant="ghost" size="sm" onClick={() => void onReview()} disabled={previewM.isPending || !!blocked}>{previewM.isPending ? "Checking…" : "Check who it reaches"}</Button>
          <span className="flex-1" />
          <Button variant="ghost" size="sm" onClick={onSaveDraft} disabled={saveDraft.isPending}>{saveDraft.isPending ? "Saving…" : "Save as draft"}</Button>
          {draftId && (
            <ConfirmDialog
              trigger={<Button size="sm" variant="ghost" disabled={deleteDraft.isPending}>Delete draft</Button>}
              title="Delete this draft?"
              description="The draft is removed. Nothing was sent, so nothing else changes."
              confirmLabel="Delete draft"
              cancelLabel="Keep it"
              variant="destructive"
              onConfirm={() => deleteDraft.mutate(draftId, { onSuccess: onDeleted, onError: (e) => setNotice({ tone: "bad", text: `${refusalSentence(e, "We could not delete that draft.")} Nothing was sent.` }) })}
            />
          )}
          <Button disabled={createM.isPending || previewM.isPending || !!blocked || !sendReady} onClick={() => void onSendPressed()}>{createM.isPending ? "Setting up…" : whenPrimary}</Button>
        </div>
        <ConfirmAction
          open={rewriting && rewritePrice !== undefined}
          onOpenChange={setRewriting}
          title="Rewrite the values with Peakhour?"
          what="Peakhour rewrites the values you filled in, in your brand's voice. The message Meta approved is not changed, and nothing is sent to shoppers."
          where="This page only"
          stops="Read the result before you send; you can edit it."
          cost={rewritePrice}
          confirmLabel="Rewrite"
          pending={rewrite.isPending}
          onConfirm={onRewrite}
        />
        {preview && preview.value.problems.length === 0 && (
          <ConfirmAction
            open={confirming}
            onOpenChange={setConfirming}
            title={`${preview.draft.scheduledFor ? "Schedule" : "Send"} to ${preview.value.audienceSize} ${preview.value.audienceSize === 1 ? "shopper" : "shoppers"}${preview.draft.scheduledFor ? "" : " now"}?`}
            what={confirmSentence(preview.value.audienceSize, "", preview.draft.scheduledFor ? new Date(preview.draft.scheduledFor) : null, (d) => formatDateTime(d)).trim()}
            where="WhatsApp, to shoppers who agreed to hear about offers"
            stops={NOT_UNDOABLE}
            cost={preview.value.estimate ? `About ${moneyMinor(preview.value.estimate.totalMinor, preview.value.estimate.currency, formatNumber)} billed by Meta to your WhatsApp account. No Peaks are used.` : "Billed by Meta to your WhatsApp account. No Peaks are used."}
            confirmLabel={preview.draft.scheduledFor ? "Schedule send" : "Send now"}
            pending={createM.isPending}
            onConfirm={() => void onConfirm()}
          />
        )}
      </CardContent>
    </Card>
  );
}

export function BroadcastRow({ b, currency, busy = false, onCancel }: { b: Broadcast; currency: string | null; busy?: boolean; onCancel: () => void }) {
  const { formatNumber, formatDateTime } = useLocale();
  const notSent = notSentLine(b.counts);
  // Only a promo still waiting to go out is read against Meta's list. A sent or cancelled one makes no claim about today's approval.
  const templates = useWaTemplates(b.status === "scheduled");
  const approved = b.status === "scheduled" && !!templates.data && !templates.data.error && templates.data.templates.some((t) => t.name === b.templateName);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {b.name} <Badge variant={b.status === "cancelled" ? "outline" : "secondary"}>{STATUS_LABEL[b.status]}</Badge>
          {approved && <Badge variant="secondary" data-approved="meta">Message approved by Meta</Badge>}
        </CardTitle>
        <CardDescription>
          {audienceSentence(b.audience)} · {b.audienceSize} {b.audienceSize === 1 ? "shopper" : "shoppers"}
          {b.status === "scheduled" ? ` · starts ${formatDateTime(b.scheduledFor)}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">{b.message}</p>
        {b.status !== "cancelled" && (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {resultsLine(b.counts, formatNumber).map((r) => (
              <div key={r.label}>
                <dt className="text-xs text-muted-foreground">{r.label}</dt>
                <dd className="font-semibold">{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {b.counts.attributedMinor > 0 && currency && <p className="text-xs text-muted-foreground">Orders placed within 7 days of the message by the people it reached: {moneyMinor(b.counts.attributedMinor, currency, formatNumber)}. Measured from your store&apos;s orders; it shows who bought after, not proof the message caused it.</p>}
        {notSent && <p className="text-xs text-muted-foreground">{notSent}.</p>}
        {b.canCancel ? (
          <ConfirmDialog
            trigger={<Button variant="outline" size="sm" disabled={busy}>Cancel promo</Button>}
            title="Cancel this promo?"
            description="Nothing has been sent yet. Cancelling stops it for everyone. After it starts, it cannot be cancelled."
            confirmLabel="Yes, cancel it"
            cancelLabel="Keep it"
            variant="destructive"
            onConfirm={onCancel}
          />
        ) : b.status === "sending" || b.status === "sent" ? (
          <p className="text-xs text-muted-foreground">{NOT_UNDOABLE}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
