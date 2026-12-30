"use client";

import { canMakePictures } from "@/lib/studio-flow";
import { StudioSteps } from "@/components/studio/studio-steps";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { MediaImage } from "@/components/shared/media-image";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { Toolbar } from "@/components/console/toolbar";
import { ConfirmAction } from "@/components/console/confirm-action";
import { StatusPill } from "@/components/console/status-pill";
import { useMakeFinalFlow } from "@/components/studio/make-final";
import { MakeFinalSheet } from "@/components/studio/make-final-sheet";
import { useFinalPrice } from "@/hooks/use-final-price";
import { usePress, usePressQuote, useRemoveFromShortlist, useShortlist, useStudioAbilities } from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { useLibrary } from "@/hooks/use-studio-library";
import type { LibraryItem } from "@/lib/api/creative";
import { channelChips, ceilToFive, filterShortlist, isShortlistTab, keptLine, NO_FILTERS, postCount, postMeta, postsLabel, isForNoPost, finalLands, heartDay, previewKicker, previewTag, rowNote, shapeLine, type ShortlistFilters, type ShortlistTab } from "@/lib/studio-shortlist";
import { channelLabel } from "@/lib/studio-publish";
import { useMemory } from "@/hooks/use-studio-memory";
import { useTeamClock } from "@/hooks/use-inbox-desk";
import type { MemoryRead } from "@/lib/api/creative";
import type { ShortlistItem, WhyLine } from "@/lib/api/creative-studio";
import { ideasFeedStatus, STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { isEligibleForFinal, MAX_FINALS_PER_PRESS, receiptsOf, shortlistChip, STUDIO_PATHS, studioRefusal } from "@/lib/studio-flow";
import { assembleMemory, tasteLines } from "@/lib/studio-memory";
import { groupByCreative } from "@/components/studio/shortlist-screen";

import { formatInBusinessZone } from "@/lib/zoned-format";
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
        <PriceButton peaksIcon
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

/**
 * "Make 2 more like this · up to N Peaks". The price is the quote of exactly this press (the ceiling is rounded UP to the next 5), shown on the button before it is pressed; the
 * press itself waits for a confirm that says it again. Off, with the reason, while previews are not available; a refusal is told, nothing is charged.
 */
export function MoreLikeThis({ creativeId, canMake, whole = false }: { creativeId: string; canMake: boolean; whole?: boolean }) {
  const availability = useStudioAvailability();
  const on = canMakePictures(availability.capabilities, whole);
  const quote = usePressQuote(creativeId, "more", 2, canMake && on);
  const press = usePress();
  const [open, setOpen] = useState(false);
  const peaks = quote.quote?.totalPeaks;
  if (!canMake) return null;
  const upTo = peaks !== undefined ? ceilToFive(peaks) : undefined;
  return (
    <>
      <PriceButton peaksIcon type="button" variant="outline" disabled={!on || quote.notReleased || peaks === undefined || press.isPending} price={upTo !== undefined ? { upTo } : undefined} onClick={() => setOpen(true)}>
        {S.moreLikeThis}
      </PriceButton>
      <ConfirmAction
        open={open}
        onOpenChange={setOpen}
        title={S.moreConfirm.title}
        what={`${S.moreConfirm.what} ${S.moreConfirm.charged}`}
        cost={upTo !== undefined ? { upTo } : undefined}
        peaksIcon
        confirmLabel={S.moreConfirm.go}
        pending={press.isPending}
        onConfirm={() =>
          press.mutate(
            { id: creativeId, kind: "more", count: 2, receipts: receiptsOf(quote.quote) },
            { onSuccess: () => toast.success(STUDIO_COPY.tweak.started), onError: (e) => toast.error(studioRefusal(e, "Making previews").text) },
          )
        }
      />
    </>
  );
}

/** The one preview a sheet was opened for, and how its page hears that finals are switched off. */
interface Making {
  previewId: string;
  off: () => void;
}

function Detail({ item, groupSize, memory, onMake }: { item: ShortlistItem; groupSize: number; memory: Parameters<typeof WhyCard>[0]["memory"]; onMake: (m: Making) => void }) {
  const flow = useMakeFinalFlow();
  const { canMake } = useStudioAbilities();
  const remove = useRemoveFromShortlist();
  const eligible = isEligibleForFinal(item);
  // A look that has its final offers no other: the row says so.
  const made = shortlistChip(item) === "made";
  const quote = useFinalPrice([item], flow.final === "on" && canMake && eligible);
  const q = quote.quote;
  const title = item.headline || S.untitled;
  const postTitle = item.post?.title ?? "";
  return (
    <>
      <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="shortlist-detail">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="shortlist-detail" className="font-display text-base font-semibold">
            {title}
          </h2>
          <span className="text-sm text-muted-foreground">{previewKicker(item, postTitle)}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          {shapeLine(item)}
          {[item.productTitle, item.note].filter(Boolean).map((t) => ` · ${t}`)}
        </p>
        <div className="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-muted">
          {item.thumbUrl ? <MediaImage src={item.thumbUrl} alt={title} width={720} height={405} className="size-full object-contain" /> : <span className="text-sm text-muted-foreground">No picture to show</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.kind === "words" ? (
            <p className="text-sm text-muted-foreground">Words have no final to make. Open it to use them in a post.</p>
          ) : made ? null : (
            <PriceButton peaksIcon
              type="button"
              disabled={!eligible || flow.final !== "on" || !canMake || !q}
              price={q ? (q.free ? 0 : q.peaks) : undefined}
              onClick={() => onMake({ previewId: item.previewId, off: () => flow.setOffNow(true) })}
            >
              {flow.final === "coming_soon" ? S.finalSoon : "Make final"}
            </PriceButton>
          )}
          {item.kind !== "words" && <MoreLikeThis creativeId={item.creativeId} canMake={canMake} whole={item.productTitle === null} />}
          <Button asChild variant="ghost">
            <Link href={STUDIO_PATHS.creative(item.creativeId)}>Open all previews</Link>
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
        {(item.kind !== "words" || groupSize > 1) && (
        <p className="text-sm text-muted-foreground">
          {item.kind !== "words" && !made && `Each final is made from the exact preview you picked. ${finalLands(item)}`}
          {groupSize > 1 ? `${item.kind !== "words" ? " " : ""}The other ${groupSize - 1} kept ${groupSize - 1 === 1 ? "preview stays" : "previews stay"} here until you remove ${groupSize - 1 === 1 ? "it" : "them"}.` : ""}
        </p>
        )}
        {!canMake && <p className="text-sm text-muted-foreground">{STUDIO_COPY.refusal.askAnEditorToMake}</p>}
      </section>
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
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlTab = params.get("tab");
  const tab: ShortlistTab = isShortlistTab(urlTab) ? urlTab : "waiting";
  const [filters, setFilters] = useState<Omit<ShortlistFilters, "tab">>(NO_FILTERS);
  const finals = useLibrary({ view: "made", page: 1 });
  const [making, setMaking] = useState<Making | null>(null);
  const setTab = (key: string) => {
    if (!isShortlistTab(key)) return;
    const next = new URLSearchParams(params.toString());
    next.set("tab", key);
    next.delete("item");
    // a channel chosen on one tab is not carried to the other
    setFilters((f) => (f.channel === null ? f : { ...f, channel: null }));
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const waiting = useMemo(() => items.filter((i) => !isForNoPost(i)), [items]);
  const scratch = useMemo(() => items.filter(isForNoPost), [items]);
  // A post's group is made from ALL of its kept previews in the tab; the filters then choose which rows show. So the heading and the detail always say the true kept count.
  const rows = useMemo(() => {
    const which = tab === "scratch" ? "scratch" : "waiting";
    const grouped = shortlistRows(filterShortlist(items, { ...NO_FILTERS, tab: which }));
    const shown = new Set(filterShortlist(items, { ...filters, tab: which }).map((i) => i.previewId));
    const seen = new Set<string>();
    return grouped
      .filter((r) => shown.has(r.item.previewId))
      .map((r) => {
        const first = !seen.has(r.item.creativeId);
        seen.add(r.item.creativeId);
        return { ...r, first };
      });
  }, [items, filters, tab]);
  // Every preview the page holds, whatever tab or filter is on: a link that names one opens it even when a filter hides it (the list then simply does not show it).
  const held = useMemo(() => shortlistRows(items).map((r) => ({ ...r, first: true })), [items]);
  const urlItem = params.get("item");
  const heldNamed = urlItem ? held.find((r) => r.item.previewId === urlItem) : undefined;
  // a link to a preview on the OTHER tab switches to that tab, so it is found where it lives, never reported gone
  const itemTab: ShortlistTab | null = heldNamed ? (isForNoPost(heldNamed.item) ? "scratch" : "waiting") : null;
  useEffect(() => {
    if (!itemTab || itemTab === tab) return;
    const next = new URLSearchParams(params.toString());
    next.set("tab", itemTab);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [itemTab, tab, params, pathname, router]);
  // the day a heart was given is shown only once the business time zone is known; a failed read leaves the day out, never the browser's zone
  const clock = useTeamClock();
  const zone = clock.ready ? clock.zone : null;
  const channels = useMemo(() => channelChips(waiting), [waiting]);
  const ready = status === "ready";
  const chips = [
    { key: "waiting", label: S.tabs.waiting, ...(ready ? { count: postsLabel(postCount(waiting)) } : {}) },
    { key: "finals", label: S.tabs.finals, ...(finals.data ? { count: finals.data.total } : {}) },
    { key: "scratch", label: S.tabs.scratch, ...(ready ? { count: scratch.length } : {}) },
  ];
  const filtered = (tab === "waiting" && filters.channel !== null) || filters.query.trim() !== "" || filters.waitingLongOnly || filters.changedOnly;
  const clear = () => setFilters(NO_FILTERS);

  const toolbar = (
    <Toolbar
      chips={chips}
      value={tab}
      onChange={setTab}
      {...(tab !== "finals"
        ? {
            search: { value: filters.query, onChange: (query: string) => setFilters((f) => ({ ...f, query })), placeholder: S.search },
            moreFilters: (
              <div className="grid gap-2 text-sm">
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={filters.waitingLongOnly} onChange={(e) => setFilters((f) => ({ ...f, waitingLongOnly: e.target.checked }))} />
                  {S.moreFilters.waitingLong}
                </label>
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={filters.changedOnly} onChange={(e) => setFilters((f) => ({ ...f, changedOnly: e.target.checked }))} />
                  {S.moreFilters.changed}
                </label>
                <Button type="button" variant="ghost" size="sm" disabled={!filtered} onClick={clear}>
                  {S.moreFilters.clear}
                </Button>
              </div>
            ),
          }
        : {})}
    />
  );
  const channelRow =
    tab === "waiting" && channels.length > 0 ? (
      <div role="group" aria-label="Channel" className="flex flex-wrap gap-1.5">
        {channels.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={filters.channel === c.key}
            onClick={() => setFilters((f) => ({ ...f, channel: f.channel === c.key ? null : c.key }))}
            className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm ${filters.channel === c.key ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
    ) : null;

  let body: React.ReactNode;
  if (tab === "finals") body = <FinalsMade q={finals} />;
  else if (status === "loading") body = <LoadingState shape="split" label={S.loading} />;
  else if (status === "offline") body = <ErrorState what={S.error.what} reason="You're offline." onRetry={() => void q.refetch()} />;
  else if (status === "error") body = <ErrorState what={S.error.what} onRetry={() => void q.refetch()} />;
  else if (rows.length === 0 && !heldNamed) {
    const none = items.length === 0 ? SHELL : null;
    body = filtered ? (
      <EmptyState
        title={S.noMatch.title}
        text={S.noMatch.text}
        action={
          <Button type="button" variant="outline" onClick={clear}>
            {S.noMatch.action}
          </Button>
        }
      />
    ) : none ? (
      <EmptyState
        title={none.emptyTitle}
        text={none.emptyDescription}
        action={
          <Button asChild variant="outline">
            <Link href={STUDIO_ROUTES.home}>{none.emptyAction}</Link>
          </Button>
        }
      />
    ) : tab === "scratch" ? (
      <EmptyState title={S.scratchEmpty.title} text={S.scratchEmpty.text} />
    ) : (
      <EmptyState title={S.waitingEmpty.title} text={S.waitingEmpty.text} />
    );
  } else {
    body = (
      <>
        {items.some((i) => i.waitingLong) && <p className="rounded-md bg-muted px-3 py-2 text-sm">{S.reminder}</p>}
        <QueueSplit
          items={rows}
          itemKey={(r) => r.item.previewId}
          strict
          held={held}
          renderUnlisted={() => <ItemGone what="preview" />}
          listLabel="Shortlisted previews, grouped by post"
          groupHeading={(r) => (r.first ? <PostHeading item={r.item} kept={r.siblings} /> : null)}
          renderItem={(r) => (
            <span className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="size-11 shrink-0 overflow-hidden rounded-md bg-muted">
                {r.item.thumbUrl && <MediaImage src={r.item.thumbUrl} alt="" width={44} height={44} className="size-full object-cover" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {previewTag(r.item) && <span className="me-1.5 text-micro font-normal text-muted-foreground">{previewTag(r.item)}</span>}
                  <Heart aria-hidden className="me-1 inline size-3.5" />
                  {r.item.headline || S.untitled}
                  {heartDay(r.item.likedAt, zone) && <span className="ms-1.5 text-micro font-normal text-muted-foreground">{heartDay(r.item.likedAt, zone)}</span>}
                </span>
                <span className="block truncate text-micro text-muted-foreground">{rowNote(r.item)}</span>
              </span>
            </span>
          )}
          renderDetail={(r) => <Detail key={r.item.previewId} item={r.item} groupSize={r.siblings} memory={memory} onMake={setMaking} />}
        />
      </>
    );
  }
  return (
    <div className="space-y-3">
      {toolbar}
      {channelRow}
      {body}
      {/* ★Held by the page, not the preview's panel: a preview that leaves the list takes its panel with it, and an open sheet must stay to say why. */}
      <MakeFinalSheet
        open={making !== null}
        onOpenChange={(o) => !o && setMaking(null)}
        items={items.filter((i) => i.previewId === making?.previewId && isEligibleForFinal(i))}
        onNotReleased={() => making?.off()}
      />
    </div>
  );
}

/** The heading above a post's previews: its name, where and when it posts, and how many are kept. Previews of no post say so. */
function PostHeading({ item, kept }: { item: ShortlistItem; kept: number }) {
  const post = item.post;
  if (post === null) return <>{S.tabs.scratch} · {kept === 1 ? "1 kept" : `${kept} kept`}</>;
  // an api that predates the post field: the heading is the preview's own name
  if (post === undefined) return <>{item.headline || S.untitled} · {keptLine(kept)}</>;
  const meta = postMeta(post);
  return (
    <>
      {post.title}
      {meta ? ` · ${meta}` : ""} · {keptLine(kept)}
    </>
  );
}

/** "Finals made": the pictures already finished, newest first, each opening its page or its place in Drive. A failed read says so. */
function FinalsMade({ q }: { q: ReturnType<typeof useLibrary> }) {
  if (q.isPending && !q.isError) return <LoadingState shape="list" label={S.finals.loading} />;
  if (q.isError) return <ErrorState what={S.finals.what} onRetry={() => void q.refetch()} />;
  const rows: LibraryItem[] = q.data?.items ?? [];
  if (rows.length === 0) return <EmptyState title={S.finals.emptyTitle} text={S.finals.emptyText} />;
  const total = q.data?.total ?? rows.length;
  return (
    <div className="space-y-2">
    <ul aria-label={S.tabs.finals} className="divide-y rounded-lg border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
          <span className="size-11 shrink-0 overflow-hidden rounded-md bg-muted">{r.thumbUrl && <MediaImage src={r.thumbUrl} alt="" width={44} height={44} className="size-full object-cover" />}</span>
          <span className="min-w-0 flex-1">
            <b className="block truncate font-medium">{r.headline || S.untitled}</b>
            <span className="block text-micro text-muted-foreground">
              {formatInBusinessZone(r.updatedAt, undefined, { day: "numeric", month: "short" })}
              {r.publish.channels.length > 0 ? ` · ${r.publish.channels.map(channelLabel).join(", ")}` : ""}
            </span>
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href={STUDIO_PATHS.creative(r.id)}>{S.finals.open}</Link>
          </Button>
        </li>
      ))}
    </ul>
    {total > rows.length && (
      <p className="text-sm text-muted-foreground">
        {S.finals.showing(rows.length, total)}{" "}
        <Link href={STUDIO_PATHS.library} className="underline underline-offset-2">
          {S.finals.seeAll}
        </Link>
      </p>
    )}
    </div>
  );
}
