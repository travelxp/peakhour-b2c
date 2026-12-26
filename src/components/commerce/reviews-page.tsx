"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { SavedReplyPicker, appendReply } from "@/components/inbox/saved-reply-picker";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { Toolbar } from "@/components/console/toolbar";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { JudgeMeCard } from "@/components/commerce/judgeme-card";
import { useWindow } from "@/components/console/window-picker";
import { usePublishReply, useReviewDone, useReviewsWindow } from "@/hooks/use-commerce-console";
import { promiseList, promisesOfRefusal, publishStance, refusalCode, refusalSentence, reviewSourceGroups, sharePct, tileDeltaOf, windowWords, type ReviewsWindow } from "@/lib/api/commerce-console";
import { useCommercePrice } from "@/hooks/use-commerce-price";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import { ROLE_REASON } from "@/lib/autonomy";
import { useLocale } from "@/hooks/use-locale";
import { useBusinessZone } from "@/hooks/use-business-zone";
import {
  useAnalyzeReviews,
  useDraftResponse,
  useProposeFix,
  useReviewsList,
  useReviewsSummary,
  type ReputationSummary,
  type ReviewListItem,
  type ReviewSentiment,
} from "@/hooks/use-commerce-reputation";
import { themeSinceLine, filterReviews, initialsOf, reviewCounts, starsWords, type ReviewFilter } from "@/lib/commerce-console";

const SENTIMENT_LABEL: Record<ReviewSentiment, string> = { positive: "Positive", mixed: "Mixed", neutral: "Neutral", negative: "Negative" };

export function ReviewsPage() {
  return (
    <CommerceGate name="Product reviews">
      <ReviewsBody />
    </CommerceGate>
  );
}

function ReviewsBody() {
  const w = useWindow();
  const summary = useReviewsSummary(w);
  const list = useReviewsList("all");
  const win = useReviewsWindow(w);
  const [filter, setFilter] = useState<ReviewFilter>("needs_reply");
  const [q, setQ] = useState("");
  const items = list.data?.items;
  const counts = useMemo(() => reviewCounts(items ?? []), [items]);
  const rows = useMemo(() => filterReviews(items ?? [], filter, q), [items, filter, q]);
  const sources = useMemo(() => reviewSourceGroups(items ?? []), [items]);

  if (summary.isPending) return <LoadingState shape="tiles" label="Loading your product reviews" />;
  if (!summary.data) {
    if (isNoStore(summary.error)) return <ConnectStore what="Product reviews" />;
    return <ErrorState what="your product reviews" reason="Nothing was changed." onRetry={() => void summary.refetch()} />;
  }
  const s = summary.data;
  if (s.totalReviews === 0) {
    return (
      <div className="flex flex-col gap-4">
        <JudgeMeCard />
        <EmptyState title="No reviews have synced yet" text="Once your store's reviews sync, your top issues and what shoppers say appear here." />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <JudgeMeCard />
      <ReviewTiles s={s} needsReply={list.isError ? null : counts.needs_reply} listReady={!!items} win={win.data ?? null} winFailed={win.isError} vs={w.compareLabel} words={windowWords(w)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <TopIssues s={s} />
        <WhatShoppersSay s={s} />
      </div>
      {(sources.posts || sources.manual) && (
        <div className="flex flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground" data-testid="review-source-banner">
          {sources.posts && (
            <p>
              These reviews are read from <b className="font-semibold text-foreground">{sources.posts}</b>. Peakhour drafts the reply. Press Publish reply to post it on your product.
            </p>
          )}
          {sources.manual && (
            <p>
              These reviews are read from <b className="font-semibold text-foreground">{sources.manual}</b>. Peakhour drafts the reply; you post it there, then press I posted it myself.
            </p>
          )}
        </div>
      )}
      <Toolbar
        chips={[
          { key: "needs_reply", label: "Needs a reply", count: items ? counts.needs_reply : "?" },
          { key: "replied", label: "Replied", count: items ? counts.replied : "?" },
          { key: "low", label: "1–2 stars", count: items ? counts.low : "?" },
          { key: "all", label: "All", count: items ? counts.all : "?" },
        ]}
        value={filter}
        onChange={(k) => setFilter(k as ReviewFilter)}
        search={{ value: q, onChange: setQ, placeholder: "Search reviews…" }}
      />
      {list.isError && items && <ErrorState what="the latest reviews" reason="Showing the ones loaded before." onRetry={() => void list.refetch()} />}
      {list.isPending ? (
        <LoadingState shape="split" label="Loading reviews" />
      ) : !items ? (
        <ErrorState what="the review queue" reason="This is a problem reading it, not an empty queue." onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={filter === "needs_reply" ? "No reviews need a reply" : "No reviews in this view"} text="Change the filter or the search to see more." />
      ) : (
        <QueueSplit
          listLabel="Product reviews"
          items={rows}
          itemKey={(r) => r.id}
          renderItem={(r) => (
            <>
              <span aria-hidden className="grid size-8 flex-none place-items-center rounded-full bg-muted text-micro font-semibold">{initialsOf(r.authorName)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2"><b className="line-clamp-1 font-semibold">{r.authorName || "A shopper"} · {starsWords(r.rating)}</b></span>
                <span className="line-clamp-2 text-micro text-muted-foreground">{r.title ? `${r.title}: ` : ""}{r.bodySnippet ?? ""}</span>
              </span>
            </>
          )}
          renderDetail={(r) => <ReviewDetail key={r.id} review={r} />}
        />
      )}
    </div>
  );
}

function ReviewTiles({ s, needsReply, listReady, win, winFailed, vs, words }: { s: ReputationSummary; needsReply: number | null; listReady: boolean; win: ReviewsWindow | null; winFailed: boolean; vs: string; words: string }) {
  const { formatNumber } = useLocale();
  if (win) {
    const c = win.current;
    const p = win.prior;
    const pos = sharePct(c.positive, c.analysed);
    const posPrev = sharePct(p.positive, p.analysed);
    return (
      <TileGrid>
        <Tile label="Average rating" value={c.averageRating !== null ? `${c.averageRating} ★` : undefined} na={c.averageRating === null ? "No reviews in this period" : undefined} delta={tileDeltaOf(c.averageRating, p.averageRating, vs)} source={`${formatNumber(c.count)} reviews · ${words}`} />
        <Tile label="New reviews" value={formatNumber(c.count)} delta={tileDeltaOf(c.count, p.count, vs)} source={`${formatNumber(c.replied)} replied · ${words}`} />
        <Tile label="Positive" value={pos === null ? undefined : `${pos}%`} na={pos === null ? "Not counted: analyse the new reviews first" : undefined} delta={tileDeltaOf(pos, posPrev, vs)} source={pos === null ? undefined : `${formatNumber(c.analysed)} analysed reviews · 4 and 5 stars read as positive`} />
        <Tile label="Needs a reply" value={needsReply === null || !listReady ? undefined : formatNumber(needsReply)} na={needsReply === null ? "Couldn't read the queue" : !listReady ? "Loading the queue" : undefined} source="right now, all time" />
      </TileGrid>
    );
  }
  const analysed = Object.values(s.sentimentBreakdown).reduce((a, b) => a + b, 0);
  const positive = analysed > 0 ? Math.round((s.sentimentBreakdown.positive / analysed) * 100) : null;
  return (
    <TileGrid>
      <Tile label="Average rating" value={s.averageRating !== null ? `${s.averageRating} ★` : undefined} na={s.averageRating === null ? "No ratings yet" : undefined} source={`${formatNumber(s.totalReviews)} reviews in total · all time${winFailed ? " · this period could not be read" : ""}`} />
      <Tile label="Replied" value={formatNumber(s.respondedReviews)} source={`of ${formatNumber(s.totalReviews)} reviews · all time`} />
      <Tile label="Positive" value={positive === null ? undefined : `${positive}%`} na={positive === null ? "Not counted: analyse the new reviews first" : undefined} source={positive === null ? undefined : `${formatNumber(analysed)} analysed reviews · 4 and 5 stars read as positive`} />
      <Tile label="Needs a reply" value={needsReply === null || !listReady ? undefined : formatNumber(needsReply)} na={needsReply === null ? "Couldn't read the queue" : !listReady ? "Loading the queue" : undefined} />
    </TileGrid>
  );
}

export function TopIssues({ s }: { s: ReputationSummary }) {
  const analyze = useAnalyzeReviews();
  const propose = useProposeFix();
  const price = useCommercePrice("reviewAnalysis");
  const [done, setDone] = useState<Set<string>>(new Set());
  const themes = s.topThemes.slice(0, 6);
  const zone = useBusinessZone();
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Top issues</h2>
        <span className="ml-auto text-sm text-muted-foreground">{typeof s.reviewsInWindow === "number" ? `from ${s.reviewsInWindow} new ${s.reviewsInWindow === 1 ? "review" : "reviews"}` : `from ${s.analysedReviews} analysed reviews`}</span>
      </div>
      {themes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{s.analysedReviews === 0 ? "Analyse your reviews to surface recurring themes." : "No recurring themes yet."}</p>
      ) : (
        <ul className="flex flex-col">
          {themes.map((t) => (
            <li key={t.theme} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm first:border-t-0">
              <span className="flex min-w-32 flex-1 flex-col gap-px">
                <b className="font-semibold capitalize">{t.theme.replace(/_/g, " ")}</b>
                <span className="text-micro text-muted-foreground">{[t.product ? `${t.product.name} · ${t.count} ${t.count === 1 ? "review" : "reviews"}` : t.negativeCount > 0 ? `${t.negativeCount} negative of ${t.count}` : `${t.count} mentions`, zone ? themeSinceLine({ trend: t.trend ?? null, count: t.count, recentCount: t.recentCount ?? 0, firstMentionAt: t.firstMentionAt ?? null }, zone) : null].filter(Boolean).join(", ")}</span>
              </span>
              {t.trend && <StatusPill tone={t.trend === "rising" ? "high" : "med"}>{t.trend === "rising" ? "Rising" : "Steady"}</StatusPill>}
              {t.negativeCount > 0 &&
                (done.has(t.theme) ? (
                  <StatusPill tone="gold">Proposed</StatusPill>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={propose.isPending && propose.variables === t.theme}
                    onClick={() =>
                      propose.mutate(t.theme, {
                        onSuccess: () => {
                          setDone((prev) => new Set(prev).add(t.theme));
                          toast.success("Fix proposed", { description: "It is waiting for your approval." });
                        },
                        onError: () => toast.error("Couldn't propose the fix", { description: "Nothing was changed. Try again." }),
                      })
                    }
                  >
                    Propose fix
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      )}
      {s.pendingReviews > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-2">
          <PriceButton
            size="sm"
            price={price}
            disabled={analyze.isPending}
            onClick={() =>
              analyze.mutate(undefined, {
                onSuccess: (r) => toast.success(`Analysed ${r.analysed} ${r.analysed === 1 ? "review" : "reviews"}`),
                onError: () => toast.error("Couldn't analyse the reviews", { description: "Nothing was changed. Try again." }),
              })
            }
          >
            {analyze.isPending ? "Analysing…" : `Analyse ${s.pendingReviews} new`}
          </PriceButton>
        </div>
      )}
    </section>
  );
}

function WhatShoppersSay({ s }: { s: ReputationSummary }) {
  const entries = (Object.keys(SENTIMENT_LABEL) as ReviewSentiment[]).map((k) => ({ k, n: s.sentimentBreakdown[k] ?? 0 })).filter((e) => e.n > 0);
  const total = entries.reduce((a, e) => a + e.n, 0);
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <h2 className="font-display text-[0.9375rem] font-semibold">What shoppers say</h2>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">Analyse your reviews to see how shoppers feel.</p>
      ) : (
        entries.map((e) => (
          <div key={e.k} className="flex flex-col gap-1 text-sm">
            <span>{SENTIMENT_LABEL[e.k]} · {e.n}</span>
            <Progress value={(e.n / total) * 100} aria-label={`${SENTIMENT_LABEL[e.k]}: ${e.n} of ${total} reviews`} />
          </div>
        ))
      )}
    </section>
  );
}

function ReviewDetail({ review }: { review: ReviewListItem }) {
  const draft = useDraftResponse();
  const price = useCommercePrice("reviewReply");
  const fresh = draft.data?.reviewId === review.id ? draft.data.draft : null;
  // Once published, only the server's words: they are what is on the product, which a draft made in this session may not be.
  const stored = review.responseStatus === "published" ? review.responseDraft : (fresh ?? review.responseDraft);
  const [text, setText] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // "I allow this": the merchant has read what the reply promises and will keep it. Any change to the words takes it back.
  const [allowed, setAllowed] = useState(false);
  const shown = text ?? stored ?? "";
  // What the api would see: trimmed, and blank is no reply at all.
  const reply = shown.trim();
  const published = review.responseStatus === "published";
  const publish = usePublishReply();
  const done = useReviewDone();
  // C5, C6: see `publishStance`.
  const { mayPublish, cannotPost } = publishStance(useOrgRole(), publish.error);
  // What the reply promises: everything the api has told us, kept while the merchant edits (the first draft's promises, a fresh draft's, and what a refusal of the edited words named).
  const refused = [...promisesOfRefusal(publish.error), ...promisesOfRefusal(done.error)];
  const promises = published ? [] : [...new Set([...(fresh !== null ? draft.data?.promises ?? [] : review.promises ?? []), ...refused])];
  const flagged = promises.length > 0 && !allowed;
  // Edited words are checked by the api when they are used, so the buttons wait only for words the api has flagged: the untouched draft, or a refusal of the edit.
  const held = flagged && (text === null || refused.length > 0);
  const change = (next: string) => {
    setText(next);
    setAllowed(false);
    publish.reset();
    done.reset();
  };
  const insertSaved = (body: string): boolean => {
    const r = appendReply(shown, body, 20000);
    if (!r.fitted) return false;
    change(r.text);
    setEditing(true);
    return true;
  };

  // ★`mutateAsync`, not the callbacks of `mutate`: the list is read again after the answer, so this review may already be gone from the view, and the merchant must still be told.
  const publishReply = () => {
    publish.mutateAsync({ reviewId: review.id, ...(text !== null ? { reply } : {}), confirmPromises: allowed }).then(
      (r) => toast.success("Reply posted", r?.note ? { description: r.note, duration: 15000 } : undefined),
      (e) => {
        // a promise refusal is shown on the card, which stays
        if (promisesOfRefusal(e).length > 0) return;
        const unsure = ["REPLY_UNCONFIRMED", "REPLY_NOT_RECORDED"].includes(refusalCode(e) ?? "");
        toast.error(unsure ? "Couldn't confirm the reply" : "Couldn't publish the reply", { description: refusalSentence(e, "Nothing was changed."), duration: 15000 });
      },
    );
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reply);
      toast.success("Reply copied", { description: "Paste it under the review in your store." });
    } catch {
      toast.error("Couldn't copy the reply", { description: "Select the text and copy it yourself." });
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{review.authorName || "A shopper"}</h2>
        <span className="ml-auto text-sm text-muted-foreground">{starsWords(review.rating)}{review.sentiment ? ` · ${SENTIMENT_LABEL[review.sentiment]}` : ""}</span>
      </div>
      <div className="flex flex-col gap-2">
        <div className="rounded-lg bg-muted px-3 py-2 text-sm">{review.title && <b className="block font-semibold">{review.title}</b>}{review.bodySnippet ?? "No text with this review."}</div>
        {published ? (
          <div className="rounded-lg border px-3 py-2 text-sm">
            <small className="block text-micro text-muted-foreground">Published reply</small>
            {stored}
          </div>
        ) : shown || editing ? (
          <div className="rounded-lg border border-primary px-3 py-2 text-sm">
            {editing ? <Textarea aria-label="Edit the reply" rows={5} value={shown} onChange={(e) => change(e.target.value)} /> : <p className="whitespace-pre-wrap">{shown}</p>}
            <small className="mt-1 block text-micro text-muted-foreground">Draft by Peakhour · edit before you use it</small>
          </div>
        ) : null}
        {flagged && (
          <div role="alert" className="flex flex-col gap-1.5 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm" data-testid="promise-flag">
            <p>
              <b className="font-semibold">This reply promises {promiseList(promises)}.</b> Peakhour never promises anything for you. Edit it, or confirm you will keep the promise.
              {text !== null && refused.length === 0 && " You have edited it; Peakhour checks your new words when you use the reply."}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>
              <Button size="sm" variant="outline" onClick={() => setAllowed(true)}>I allow this</Button>
            </div>
          </div>
        )}
      </div>
      {!published && (
        <div className="flex flex-wrap items-center gap-1.5">
          {reply && <Button variant="outline" size="sm" onClick={() => setEditing((e) => !e)}>{editing ? "Done editing" : "Edit"}</Button>}
          <PriceButton
            variant={shown ? "outline" : "default"}
            size="sm"
            price={price}
            disabled={draft.isPending}
            onClick={() => {
              setText(null);
              setAllowed(false);
              setEditing(false);
              publish.reset();
              done.reset();
              draft.mutate(review.id, { onError: () => toast.error("Couldn't draft a reply", { description: "You were not charged. Try again." }) });
            }}
          >
            {draft.isPending ? "Drafting…" : shown ? "Draft again" : "Draft reply"}
          </PriceButton>
          <SavedReplyPicker channel={review.source ?? "other"} label="Use a saved reply · free" draft={shown} disabled={draft.isPending} onInsert={insertSaved} />
          {reply && <Button variant="outline" size="sm" disabled={held} title={held ? "Edit the promise out, or press I allow this first." : undefined} onClick={() => void copy()}>Copy reply</Button>}
        </div>
      )}
      {!published && reply && (
        <div className="flex flex-col gap-1.5 border-t pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {cannotPost ? (
              <Button size="sm" disabled={held} title={held ? "Edit the promise out, or press I allow this first." : undefined} onClick={() => void copy()}>Copy the reply</Button>
            ) : (
              <Button size="sm" disabled={!mayPublish || publish.isPending || held} title={mayPublish ? (held ? "Edit the promise out, or press I allow this first." : undefined) : ROLE_REASON.editor} onClick={publishReply}>{publish.isPending ? "Publishing…" : "Publish reply"}</Button>
            )}
            <Button
              size="sm"
              variant={cannotPost ? "default" : "outline"}
              disabled={done.isPending || held}
              title={held ? "Edit the promise out, or press I allow this first." : undefined}
              onClick={() => done.mutate({ reviewId: review.id, reply, confirmPromises: allowed }, { onSuccess: () => toast.success("Marked as done"), onError: (e) => { if (promisesOfRefusal(e).length === 0) toast.error("Couldn't mark it done", { description: refusalSentence(e, "Nothing was changed.") }); } })}
            >
              I posted it myself
            </Button>
          </div>
          {!mayPublish && !cannotPost && <p className="text-micro text-muted-foreground">{ROLE_REASON.editor}</p>}
          {publish.isError && promisesOfRefusal(publish.error).length === 0 && <p role="alert" className="text-micro text-muted-foreground">{refusalSentence(publish.error, "Peakhour cannot post this reply to your store. Copy it and paste it under the review, then press I posted it myself.")}</p>}
        </div>
      )}
    </section>
  );
}
