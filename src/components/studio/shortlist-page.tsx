"use client";

import { StudioSteps } from "@/components/studio/studio-steps";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { MediaImage } from "@/components/shared/media-image";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { MakeFinalSheet, useMakeFinalFlow } from "@/components/studio/make-final";
import { useFinalQuote, useRemoveFromShortlist, useShortlist, useStudioAbilities } from "@/hooks/use-studio-flow";
import { useMemory } from "@/hooks/use-studio-memory";
import type { MemoryRead } from "@/lib/api/creative";
import type { ShortlistItem, WhyLine } from "@/lib/api/creative-studio";
import { ideasFeedStatus, STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { isEligibleForFinal, MAX_FINALS_PER_PRESS, shortlistChip, STUDIO_PATHS, studioRefusal } from "@/lib/studio-flow";
import { assembleMemory, tasteLines } from "@/lib/studio-memory";
import { groupByCreative } from "@/components/studio/shortlist-screen";

const S = STUDIO_COPY.shortlist;
const SHELL = STUDIO_COPY.shells.shortlist;

/** The shortlist with the previews of one post next to each other, newest heart first, the way the list is read (one post, then the next). */
export function shortlistRows(items: ShortlistItem[]): Array<{ item: ShortlistItem; first: boolean; siblings: number }> {
  return groupByCreative(items).flatMap((g) => g.items.map((item, i) => ({ item, first: i === 0, siblings: g.items.length })));
}

/** How many previews are waiting for a final, for the page header: only those that can be made final. */
export const waitingCount = (items: ShortlistItem[]): number => items.filter(isEligibleForFinal).length;

/** Page header actions: Make more, and "Make N finals · price" (the price is the quote of exactly that many finals). */
export function ShortlistHeaderActions() {
  const flow = useMakeFinalFlow();
  const [open, setOpen] = useState(false);
  const n = Math.min(flow.eligible.length, MAX_FINALS_PER_PRESS);
  const q = flow.barQuote.quote;
  return (
    <>
      <Button asChild variant="outline">
        <Link href={STUDIO_ROUTES.home}>Make more</Link>
      </Button>
      {flow.eligible.length > 0 && (
        <PriceButton
          type="button"
          disabled={flow.final !== "on" || !flow.canMake || !q}
          price={q ? (q.free ? 0 : q.peaks) : undefined}
          onClick={() => setOpen(true)}
        >
          {flow.final === "coming_soon" ? S.finalSoon : `Make ${n} ${n === 1 ? "final" : "finals"}`}
        </PriceButton>
      )}
      <MakeFinalSheet open={open} onOpenChange={setOpen} items={flow.eligible} onNotReleased={() => flow.setOffNow(true)} />
    </>
  );
}

/** Where a reason came from, in a few plain words. */
export const WHY_SOURCE: Record<WhyLine["source"], string> = {
  brief: "From what you asked for",
  setting: "From your Studio settings",
  brand_kit: "Brand Kit rule, always wins",
};

/**
 * "Why Studio made it this way". A preview made since the api began keeping it lists the reasons that really shaped it. One made before that has none recorded, so the card
 * falls back to what Studio holds for every preview (what it has learned and the Brand Kit rules) and says that it cannot tell which of them shaped this one.
 */
export function WhyCard({ why, memory }: { why: WhyLine[]; memory: { status: ReturnType<typeof ideasFeedStatus>; data: MemoryRead | undefined; retry: () => void } }) {
  const taste = memory.data ? tasteLines(memory.data).slice(0, 3) : [];
  const rules = memory.data?.rules.slice(0, 3) ?? [];
  return (
    <section aria-labelledby="shortlist-why" className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="shortlist-why" className="font-display text-base font-semibold">
          Why Studio made it this way
        </h2>
        <Link href="/dashboard/studio/learned" className="text-sm underline underline-offset-2">
          What we&apos;ve learned
        </Link>
      </div>
      {why.length > 0 && (
        <ul className="divide-y text-sm" data-slot="shortlist-why-lines">
          {why.map((l) => (
            <li key={l.title} className="py-2">
              <b className="font-medium">{l.title}</b>
              <span className="block text-muted-foreground">
                {WHY_SOURCE[l.source]}: {l.because}
              </span>
            </li>
          ))}
        </ul>
      )}
      {why.length === 0 && memory.status === "loading" && <LoadingState shape="list" label="Loading why" />}
      {why.length === 0 && (memory.status === "error" || memory.status === "offline") && <ErrorState what="what Studio has learned" onRetry={memory.retry} />}
      {why.length === 0 && memory.status === "ready" && taste.length === 0 && rules.length === 0 && <p className="text-sm text-muted-foreground">Studio has nothing learned about your taste yet, so it used your Brand Kit and the product photo.</p>}
      {why.length === 0 && memory.status === "ready" && (
        <ul className="divide-y text-sm">
          {taste.map((l) => (
            <li key={l.id} className="py-2">
              <b className="font-medium">{l.text}</b>
              <span className="block text-muted-foreground">From your taste. {l.evidence?.label ?? l.origin}</span>
            </li>
          ))}
          {rules.map((r) => (
            <li key={r.text} className="py-2">
              <b className="font-medium">{r.text}</b>
              <span className="block text-muted-foreground">Brand Kit rule, always wins</span>
            </li>
          ))}
        </ul>
      )}
      {why.length === 0 && <p className="text-micro text-muted-foreground">These apply to every preview. Which of them shaped this one wasn&apos;t recorded when it was made.</p>}
    </section>
  );
}

function Detail({ item, groupSize, memory }: { item: ShortlistItem; groupSize: number; memory: Parameters<typeof WhyCard>[0]["memory"] }) {
  const flow = useMakeFinalFlow();
  const { canMake } = useStudioAbilities();
  const remove = useRemoveFromShortlist();
  const [open, setOpen] = useState(false);
  const eligible = isEligibleForFinal(item);
  const quote = useFinalQuote(1, flow.final === "on" && canMake && eligible);
  const q = quote.quote;
  const title = item.headline || S.untitled;
  return (
    <>
      <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="shortlist-detail">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="shortlist-detail" className="font-display text-base font-semibold">
            {title}
          </h2>
          <span className="text-sm text-muted-foreground">{item.productTitle ?? ""}</span>
        </div>
        <div className="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-muted">
          {item.thumbUrl ? <MediaImage src={item.thumbUrl} alt={title} width={720} height={405} className="size-full object-contain" /> : <span className="text-sm text-muted-foreground">No picture to show</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.kind === "words" ? (
            <p className="text-sm text-muted-foreground">Words have no final to make. Open it to use them in a post.</p>
          ) : (
            <PriceButton
              type="button"
              disabled={!eligible || flow.final !== "on" || !canMake || !q}
              price={q ? (q.free ? 0 : q.peaks) : undefined}
              onClick={() => setOpen(true)}
            >
              {flow.final === "coming_soon" ? S.finalSoon : "Make final"}
            </PriceButton>
          )}
          <Button asChild variant="outline">
            <Link href={STUDIO_PATHS.creative(item.creativeId)}>Open to make more like this</Link>
          </Button>
          {canMake && !item.lapsed && item.state === "shortlisted" && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => remove.mutate({ creativeId: item.creativeId, previewId: item.previewId }, { onError: (e) => toast.error(studioRefusal(e).text) })}
            >
              <Heart aria-hidden className="size-4" />
              Remove heart
            </Button>
          )}
          <StatusPill tone={item.lapsed ? "med" : "ok"}>{item.lapsed ? S.chip.changed : S.chip[shortlistChip(item)]}</StatusPill>
        </div>
        <p className="text-sm text-muted-foreground">
          Each final is made from the exact preview you picked. It is saved in Drive under Made in Studio and attached to the post.
          {groupSize > 1 ? ` The other ${groupSize - 1} kept ${groupSize - 1 === 1 ? "preview stays" : "previews stay"} here until you remove ${groupSize - 1 === 1 ? "it" : "them"}.` : ""}
        </p>
        {!canMake && <p className="text-sm text-muted-foreground">{STUDIO_COPY.refusal.askAnEditorToMake}</p>}
      </section>
      <MakeFinalSheet open={open} onOpenChange={setOpen} items={[item]} onNotReleased={() => flow.setOffNow(true)} />
      <WhyCard why={item.why ?? []} memory={memory} />
    </>
  );
}

/** Step 4 once something waits in the Shortlist; an empty or still-loading one is still step 3 (hearting). */
export function shortlistStep(count: number): 3 | 4 {
  return count > 0 ? 4 : 3;
}

/** The Shortlist (T2): the step strip (step 4), then previews you hearted, grouped by post, with the price on the page. */
export function ShortlistPage() {
  // Step 4 is where the merchant is once something waits here; an empty or still-loading Shortlist is still step 3 (hearting).
  const q = useShortlist();
  return (
    <div className="space-y-4">
      <StudioSteps current={shortlistStep(q.data?.items.length ?? 0)} />
      <ShortlistBody />
    </div>
  );
}

function ShortlistBody() {
  const q = useShortlist();
  const memoryQ = useMemory();
  const memory = useMemo(
    () => ({ status: ideasFeedStatus(memoryQ), data: assembleMemory(memoryQ.data?.pages), retry: () => void memoryQ.refetch() }),
    [memoryQ],
  );
  const status = ideasFeedStatus(q);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const rows = useMemo(() => shortlistRows(items), [items]);
  if (status === "loading") return <LoadingState shape="split" label={S.loading} />;
  if (status === "offline") return <ErrorState what={S.error.what} reason="You're offline." onRetry={() => void q.refetch()} />;
  if (status === "error") return <ErrorState what={S.error.what} onRetry={() => void q.refetch()} />;
  if (rows.length === 0) {
    return (
      <EmptyState
        title={SHELL.emptyTitle}
        text={SHELL.emptyDescription}
        action={
          <Button asChild variant="outline">
            <Link href={STUDIO_ROUTES.home}>{SHELL.emptyAction}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="space-y-3">
      {items.some((i) => i.waitingLong) && <p className="rounded-md bg-muted px-3 py-2 text-sm">{S.reminder}</p>}
      <QueueSplit
        items={rows}
        itemKey={(r) => r.item.previewId}
        listLabel="Shortlisted previews, grouped by post"
        renderItem={(r) => (
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="size-11 shrink-0 overflow-hidden rounded-md bg-muted">
              {r.item.thumbUrl && <MediaImage src={r.item.thumbUrl} alt="" width={44} height={44} className="size-full object-cover" />}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium">
                <Heart aria-hidden className="me-1 inline size-3.5" />
                {r.item.headline || S.untitled}
              </span>
              <span className="block truncate text-micro text-muted-foreground">
                {r.item.productTitle ? `${r.item.productTitle} · ` : ""}
                {r.siblings === 1 ? "1 kept for this post" : `${r.siblings} kept for this post`}
                {r.first ? "" : " · same post as above"}
              </span>
            </span>
          </span>
        )}
        renderDetail={(r) => <Detail key={r.item.previewId} item={r.item} groupSize={r.siblings} memory={memory} />}
      />
    </div>
  );
}

