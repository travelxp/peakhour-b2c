"use client";

import { useEffect, useState } from "react";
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
import { Toolbar } from "@/components/console/toolbar";
import { PriceButton } from "@/components/console/price-button";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useDeletePromoDraft, usePromoDrafts, useRewritePromo, useSavePromoDraft, useSendPromoTest } from "@/hooks/use-commerce-console";
import { refusalSentence, type PromoDraft } from "@/lib/api/commerce-console";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useUrlParam } from "@/components/commerce/use-url-param";
import { useLocale } from "@/hooks/use-locale";
import { filterPromos, promoCounts, rateOf, type PromoFilter } from "@/lib/commerce-console";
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
} from "@/lib/wa-marketing";

/** An ISO time as the `datetime-local` input's value, in the browser's own zone. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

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

function PromosBody() {
  const overview = useWaOverview();
  const list = useBroadcasts();
  const [composing, setComposing] = useUrlParam("new", "");
  const [draftId, setDraftId] = useUrlParam("draft", "");
  // a name handed in by a link (Offers › Campaign ideas › Make a promo): it only names the new promo, the merchant picks everything else
  const [nameInLink, setNameInLink] = useUrlParam("name", "");
  const [startName] = useState(nameInLink);
  // read once, then taken out of the address, so a reload or a shared link does not name the next promo
  useEffect(() => {
    if (nameInLink) setNameInLink("");
  }, [nameInLink, setNameInLink]);
  const drafts = usePromoDrafts();
  const [filter, setFilter] = useState<PromoFilter>("all");
  const [q, setQ] = useState("");
  const rows = list.data;
  const counts = useMemo(() => promoCounts(rows ?? []), [rows]);
  const shown = useMemo(() => filterPromos(rows ?? [], filter, q), [rows, filter, q]);

  if (overview.isPending) return <LoadingState shape="split" label="Loading your promo messages" />;
  if (overview.isError || !overview.data) return <ErrorState what="your promo messages" reason="Nothing was sent." onRetry={() => void overview.refetch()} />;
  const d = overview.data;
  // Promos need the stop to be off and WhatsApp connected; the cart reminder's template approval is not their concern.
  const banner = d.stopped ? readinessCopy("ready", true) : d.recovery.ready === "no_whatsapp" ? readinessCopy("no_whatsapp", false) : null;
  const blocked = d.stopped ? "Your emergency stop is on, so a promo cannot be sent." : d.recovery.ready === "no_whatsapp" ? "Connect WhatsApp to send a promo." : null;

  return (
    <div className="flex flex-col gap-4" data-broadcasts="ready">
      <p className="max-w-prose text-sm text-muted-foreground">{BROADCAST_INTRO} {FEES_NOTE}</p>
      {banner && (
        <div role="status" className="rounded-lg border bg-muted/40 p-4">
          <p className="font-medium">{banner.heading}</p>
          <p className="mt-1 text-sm text-muted-foreground">{banner.body}</p>
        </div>
      )}
      <SwitchCard on={d.settings.broadcasts.enabled} />
      {composing && d.settings.broadcasts.enabled ? (
        <div className="flex flex-col gap-2">
          <div><Button variant="ghost" size="sm" onClick={() => setComposing("")}>‹ Back to promos</Button></div>
          {draftId && drafts.isPending ? <LoadingState shape="list" label="Opening your draft" /> : <Composer key={draftId || "new"} ratesAsOf={d.ratesAsOf} blocked={blocked} initial={drafts.data?.find((x) => x.id === draftId) ?? null} startName={draftId ? "" : startName} />}
        </div>
      ) : (
        <>
          {composing && <p role="status" className="text-sm text-muted-foreground">Turn promos on above to write a new one.</p>}
          <DraftsList
            drafts={drafts.data}
            failed={drafts.isError}
            canOpen={d.settings.broadcasts.enabled}
            onOpen={(id) => {
              setDraftId(id);
              setComposing("1");
            }}
          />
          <Toolbar
            chips={[
              { key: "all", label: "All", count: rows ? counts.all : "?" },
              { key: "scheduled", label: "Scheduled", count: rows ? counts.scheduled : "?" },
              { key: "sent", label: "Sent", count: rows ? counts.sent : "?" },
            ]}
            value={filter}
            onChange={(k) => setFilter(k as PromoFilter)}
            search={{ value: q, onChange: setQ, placeholder: "Search promos…" }}
          />
          {list.isPending ? (
            <LoadingState shape="split" label="Loading your promos" />
          ) : list.isError || !rows ? (
            <ErrorState what="your promos" reason="This is a problem reading them, not an empty list." onRetry={() => void list.refetch()} />
          ) : rows.length === 0 ? (
            <EmptyState title="No promos yet" text="When you send or schedule one, its results appear here." action={d.settings.broadcasts.enabled ? <Button asChild size="sm"><Link href="/dashboard/commerce/promos?new=1">New promo</Link></Button> : undefined} />
          ) : shown.length === 0 ? (
            <EmptyState title="No promos in this view" text="Change the filter or the search to see more." />
          ) : (
            <QueueSplit
              listLabel="Promo messages"
              items={shown}
              itemKey={(b: Broadcast) => b.id}
              renderItem={(b: Broadcast) => (
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2"><b className="line-clamp-1 font-semibold">{b.name}</b><span className="ml-auto text-micro text-muted-foreground">{STATUS_LABEL[b.status]}</span></span>
                  <span className="block text-micro text-muted-foreground">{audienceSentence(b.audience)} · {b.audienceSize} {b.audienceSize === 1 ? "shopper" : "shoppers"}{b.counts.sent > 0 ? ` · sent to ${b.counts.sent}` : ""}</span>
                </span>
              )}
              renderDetail={(b: Broadcast) => <PromoDetail b={b} currency={d.currency} />}
            />
          )}
          <SentTable rows={rows ?? []} currency={d.currency} />
          {rows && counts.scheduled === 0 && (
            <EmptyState title="Nothing scheduled" text='Promos you schedule appear here with their send time and reach. Pick "Schedule" when you write one.' />
          )}
        </>
      )}
    </div>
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

function SentTable({ rows, currency }: { rows: Broadcast[]; currency: string | null }) {
  const { formatNumber, formatDate } = useLocale();
  const sent = rows.filter((b) => b.status === "sending" || b.status === "sent");
  if (sent.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-2"><h2 className="font-display text-[0.9375rem] font-semibold">Sent</h2><span className="ml-auto text-sm text-muted-foreground">orders counted within 7 days of the message</span></div>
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
          { key: "failed", header: "Failed", numeric: true, render: (b: Broadcast) => formatNumber(b.counts.failed), sortValue: (b: Broadcast) => b.counts.failed },
          { key: "optedOut", header: "Opted out", numeric: true, render: (b: Broadcast) => countOrDash(b.counts.optedOut, formatNumber), sortValue: (b: Broadcast) => b.counts.optedOut ?? -1 },
          { key: "orders", header: "Orders within 7 days", numeric: true, render: (b: Broadcast) => `${b.counts.attributedOrders}${b.counts.attributedMinor > 0 && currency ? ` · ${moneyMinor(b.counts.attributedMinor, currency, formatNumber)}` : ""}`, sortValue: (b: Broadcast) => b.counts.attributedOrders },
          { key: "fee", header: "Meta fee (estimate)", numeric: true, render: (b: Broadcast) => feeCell(b, (m, c) => moneyMinor(m, c, formatNumber)), sortValue: (b: Broadcast) => b.feeEstimate?.minor ?? b.estimate?.totalMinor ?? -1 },
        ]}
      />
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

/** Promo drafts the merchant saved but did not confirm. A draft sends nothing and has no cost; it opens in the composer, which still reviews and asks before anything is sent. */
function DraftsList({ drafts, failed, canOpen, onOpen }: { drafts: PromoDraft[] | undefined; failed: boolean; canOpen: boolean; onOpen: (id: string) => void }) {
  const del = useDeletePromoDraft();
  const { formatDateTime } = useLocale();
  if (failed) return <p className="text-micro text-muted-foreground">We couldn&apos;t read your saved drafts just now.</p>;
  if (!drafts || drafts.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <h2 className="font-display text-[0.9375rem] font-semibold">Drafts</h2>
      <ul className="flex flex-col">
        {drafts.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm first:border-t-0">
            <span className="flex min-w-40 flex-1 flex-col gap-px">
              <b className="font-semibold">{x.name}</b>
              <span className="text-micro text-muted-foreground">{audienceSentence(x.audience as Broadcast["audience"])} · saved {formatDateTime(x.updatedAt)} · nothing sent</span>
            </span>
            <Button size="sm" variant="outline" disabled={!canOpen} onClick={() => onOpen(x.id)}>Open</Button>
            <ConfirmDialog
              trigger={<Button size="sm" variant="ghost" disabled={del.isPending}>Delete</Button>}
              title="Delete this draft?"
              description="The draft is removed. Nothing was sent, so nothing else changes."
              confirmLabel="Delete draft"
              cancelLabel="Keep it"
              variant="destructive"
              onConfirm={() => del.mutate(x.id)}
            />
          </li>
        ))}
      </ul>
      {del.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(del.error, "We could not delete that draft.")}</p>}
    </section>
  );
}

function Composer({ ratesAsOf, blocked, initial, startName = "" }: { ratesAsOf: string; blocked: string | null; initial: PromoDraft | null; startName?: string }) {
  const { formatNumber, formatDateTime } = useLocale();
  const templates = useWaTemplates(true);
  const [name, setName] = useState(initial?.name ?? startName);
  const [tpl, setTpl] = useState(initial ? `${initial.templateName}|${initial.language}` : "");
  const [params, setParams] = useState<string[]>(initial?.bodyParams ?? []);
  const [kind, setKind] = useState<AudienceKind>((initial?.audience.kind as AudienceKind | undefined) ?? "all_opted_in");
  const [daysText, setDaysText] = useState(String(initial?.audience.days ?? 30));
  const [productQ, setProductQ] = useState("");
  const [productId, setProductId] = useState(initial?.audience.sourceProductId ?? "");
  const [when, setWhen] = useState<"now" | "later">(initial?.scheduledFor ? "later" : "now");
  const [at, setAt] = useState(initial?.scheduledFor ? toLocalInput(initial.scheduledFor) : "");
  const [draftId, setDraftId] = useUrlParam("draft", "");
  const saveDraft = useSavePromoDraft();
  const sendTest = useSendPromoTest();
  const rewrite = useRewritePromo();
  const rewritePrice = useCommercePrice("promoRewrite");
  const [preview, setPreview] = useState<{ draft: BroadcastDraft; value: Preview } | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const products = useWaProducts(productQ, kind === "bought_product");
  const previewM = usePreviewBroadcast();
  const createM = useCreateBroadcast();

  const list = templates.data?.templates ?? [];
  const chosen = list.find((t) => `${t.name}|${t.language}` === tpl);
  // Only a list that loaded WITHOUT error and lacks the template means it is no longer approved. A failed or empty read (a refetch, a soft error) says nothing about approval: the read-error lines above show, and, as before, the server re-checks the template when the promo is created.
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
      kind === "purchased_recent" ? { kind, days: Number(daysText) } : kind === "bought_product" ? { kind, sourceProductId: productId } : { kind };
    if (kind === "purchased_recent" && (!Number.isInteger(audience.days) || audience.days! < 1 || audience.days! > 365)) return "Choose how many days back, from 1 to 365.";
    if (kind === "bought_product" && !productId) return "Choose the product.";
    let scheduledFor: string | null = null;
    if (when === "later") {
      const d = new Date(at);
      if (!at || Number.isNaN(d.getTime())) return "Choose when to send it.";
      if (d.getTime() < Date.now()) return "Choose a time that has not passed.";
      scheduledFor = d.toISOString();
    }
    return { name: name.trim(), templateName: chosen.name, language: chosen.language, bodyParams: params, audience, scheduledFor };
  }

  /** Saves what is on screen as a draft. A draft needs only a name and a template; it is never sent from here. */
  function onSaveDraft() {
    setNotice(null);
    if (!name.trim() || !chosen) return setNotice({ tone: "bad", text: "Give the promo a name and choose a template to save a draft. Nothing was sent." });
    const audience: PromoDraft["audience"] = kind === "purchased_recent" ? { kind, days: Number(daysText) } : kind === "bought_product" && productId ? { kind, sourceProductId: productId } : { kind: kind === "bought_product" ? "all_opted_in" : kind };
    saveDraft.mutate(
      { ...(draftId ? { id: draftId } : {}), name: name.trim(), templateName: chosen.name, language: chosen.language, bodyParams: params, audience, scheduledFor: when === "later" && at ? new Date(at).toISOString() : null },
      {
        onSuccess: (d) => {
          setDraftId(d.id);
          setNotice({ tone: "ok", text: "Draft saved. Nothing was sent." });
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
    if (!chosen || chosen.slots === 0) return;
    rewrite.mutate(
      { templateBody: chosen.body, bodyParams: params },
      {
        onSuccess: (next) => {
          setPreview(null);
          setParams(next);
          setNotice({ tone: "ok", text: "The values were rewritten. Read them before you review; nothing was sent." });
        },
        onError: (e) => setNotice({ tone: "bad", text: `${refusalSentence(e, "We could not rewrite that.")} You were not charged.` }),
      },
    );
  }

  async function onReview() {
    setNotice(null);
    const d = draft();
    if (typeof d === "string") return setNotice({ tone: "bad", text: `${d} Nothing was sent.` });
    try {
      setPreview({ draft: d, value: await previewM.mutateAsync(d) });
    } catch (err) {
      setPreview(null);
      setNotice({ tone: "bad", text: `${err instanceof Error ? err.message : "We could not prepare that."} Nothing was sent.` });
    }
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
      const r = await createM.mutateAsync({ draft: preview.draft, expectedAudienceSize: preview.value.audienceSize });
      setNotice({ tone: "ok", text: r.duplicate ? "That promo was already set up. Nothing new was sent." : `Done. The promo is set up for ${r.audienceSize} ${r.audienceSize === 1 ? "shopper" : "shoppers"} and will start ${preview.draft.scheduledFor ? "at the time you chose" : "shortly"}.` });
      // The whole form starts fresh: a second review of the same template and audience would be the same promo.
      setPreview(null);
      setName("");
      setTpl("");
      setParams([]);
      setKind("all_opted_in");
      setDaysText("30");
      setProductQ("");
      setProductId("");
      setWhen("now");
      setAt("");
    } catch (err) {
      // A 409 (the group changed) and any other refusal both say nothing was sent; show the group again.
      setNotice({ tone: "bad", text: err instanceof Error ? err.message : "We could not set that promo up. Nothing was sent." });
      setPreview(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>New promo</CardTitle>
        <CardDescription>Nothing is sent until you review and confirm.</CardDescription>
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
          <Label htmlFor="bc-template">Message</Label>
          <select id="bc-template" className={field} value={tpl} onChange={(e) => pickTemplate(e.target.value)}>
            <option value="">Choose an approved marketing template</option>
            {list.map((t) => (
              <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>
            ))}
          </select>
          {chosen && <p className="max-w-xl whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm">{chosen.body}</p>}
        </div>
        {chosen && chosen.slots > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Fill in the values. Everyone gets the same text, so do not use a name.</p>
            {params.map((p, i) => (
              <div key={i} className="space-y-1">
                <Label htmlFor={`bc-p${i}`}>{`Value for {{${i + 1}}}`}</Label>
                <Input id={`bc-p${i}`} className="max-w-md" value={p} onChange={(e) => { setPreview(null); setParams(params.map((x, j) => (j === i ? e.target.value : x))); }} />
              </div>
            ))}
          </div>
        )}
        {chosen && chosen.slots > 0 && (
          <div>
            <PriceButton type="button" size="sm" variant="outline" price={rewritePrice} disabled={rewrite.isPending || params.every((p) => !p.trim())} onClick={onRewrite}>
              {rewrite.isPending ? "Rewriting…" : "Rewrite the values"}
            </PriceButton>
          </div>
        )}
        <div className="space-y-1">
          <span id="bc-audience-label" className="text-sm font-medium">Who gets it</span>
          <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby="bc-audience-label" className="flex-wrap" value={kind} onValueChange={(v) => { if (v) { setKind(v as AudienceKind); setPreview(null); } }}>
            {AUDIENCE_OPTIONS.map((o) => (
              <ToggleGroupItem key={o.kind} value={o.kind} data-audience={o.kind} className="rounded-full px-3">{o.label}</ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{AUDIENCE_OPTIONS.find((o) => o.kind === kind)?.help}</p>
          <p className="text-xs text-muted-foreground">{AUDIENCE_CONSENT_LINE}</p>
        </div>
        {kind === "purchased_recent" && (
          <div className="space-y-1">
            <Label htmlFor="bc-days">Days back</Label>
            <Input id="bc-days" className="w-28" inputMode="numeric" value={daysText} onChange={(e) => { setPreview(null); setDaysText(e.target.value); }} />
          </div>
        )}
        {kind === "bought_product" && (
          <div className="space-y-1">
            <Label htmlFor="bc-product-q">Find the product</Label>
            <Input id="bc-product-q" className="max-w-md" value={productQ} onChange={(e) => { setProductQ(e.target.value); setProductId(""); setPreview(null); }} />
            <select aria-label="Product" className={field} value={productId} onChange={(e) => { setPreview(null); setProductId(e.target.value); }}>
              <option value="">Choose a product</option>
              {(products.data ?? []).map((p) => (
                <option key={p.sourceProductId} value={p.sourceProductId}>{p.title}</option>
              ))}
            </select>
          </div>
        )}
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">When</legend>
          <label className="mr-4 text-sm"><input type="radio" name="bc-when" checked={when === "now"} onChange={() => { setWhen("now"); setPreview(null); }} /> Send now</label>
          <label className="text-sm"><input type="radio" name="bc-when" checked={when === "later"} onChange={() => { setWhen("later"); setPreview(null); }} /> Schedule</label>
          {when === "later" && <Input aria-label="Send at" type="datetime-local" className="mt-1 max-w-xs" value={at} onChange={(e) => { setAt(e.target.value); setPreview(null); }} />}
        </fieldset>
        {notice && <p role={notice.tone === "bad" ? "alert" : "status"} className={notice.tone === "bad" ? "text-sm text-destructive" : "text-sm"}>{notice.text}</p>}
        {blocked && <p role="status" className="text-sm text-muted-foreground">{blocked}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void onReview()} disabled={previewM.isPending || !!blocked}>{previewM.isPending ? "Checking…" : "Review"}</Button>
          <Button variant="ghost" onClick={onSaveDraft} disabled={saveDraft.isPending}>{saveDraft.isPending ? "Saving…" : "Save as draft"}</Button>
          <Button variant="ghost" onClick={onTest} disabled={sendTest.isPending || !!blocked}>{sendTest.isPending ? "Sending…" : "Send a test to me"}</Button>
        </div>
        {preview && (
          <div className="space-y-3 rounded-lg border p-4" data-broadcast-review>
            <p className="font-medium">
              Reaches {preview.value.audienceSize} {preview.value.audienceSize === 1 ? "shopper" : "shoppers"}
              {preview.value.estimate && <> · about {moneyMinor(preview.value.estimate.totalMinor, preview.value.estimate.currency, formatNumber)}</>}
            </p>
            <p className="text-sm text-muted-foreground">{preview.value.estimateLine} Rates as of {ratesAsOf}.</p>
            <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm">{preview.value.message}</p>
            {preview.value.problems.length > 0 ? (
              <ul role="alert" className="list-disc pl-5 text-sm text-destructive">
                {preview.value.problems.map((p) => (<li key={p}>{p}</li>))}
              </ul>
            ) : (
              <>
                <p className="text-sm">{NOT_UNDOABLE}</p>
                {noLongerApproved && <p role="status" className="text-sm text-muted-foreground">Meta no longer lists this template as approved, so it cannot be sent.</p>}
                <Button disabled={createM.isPending || !sendReady} onClick={() => setConfirming(true)}>{createM.isPending ? "Setting up…" : preview.draft.scheduledFor ? "Schedule…" : "Send…"}</Button>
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
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function BroadcastRow({ b, currency, busy = false, onCancel }: { b: Broadcast; currency: string | null; busy?: boolean; onCancel: () => void }) {
  const { formatNumber, formatDateTime } = useLocale();
  const notSent = notSentLine(b.counts);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {b.name} <Badge variant={b.status === "cancelled" ? "outline" : "secondary"}>{STATUS_LABEL[b.status]}</Badge>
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
