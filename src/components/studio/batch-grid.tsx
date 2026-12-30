"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Heart, LayoutGrid } from "lucide-react";
import { ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/molecules/empty-state";
import { QueryError } from "@/components/dashboard/query-error";
import { PreviewSkeletonTile } from "@/components/studio/preview-card";
import { NotForMeDialog } from "@/components/studio/creative-sections";
import { MakeFinalSheet } from "@/components/studio/make-final-sheet";
import { BatchStartFlow, MakeForSeveralButton } from "@/components/studio/batch-start";
import { QuoteBlock, usePeaksLeft, type QuoteBlockState } from "@/components/studio/studio-quote";
import { MediaImage } from "@/components/shared/media-image";
import { useFinalPrice } from "@/hooks/use-final-price";
import { useIsMobile } from "@/hooks/use-mobile";
import { useBatch, useBatchAction, useRecentBatches } from "@/hooks/use-studio-pro";
import { FLOW_KEYS, usePress, usePressQuote, useStudioAbilities } from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import type { BatchOp, BatchPreview, BatchView, ShortlistItem } from "@/lib/api/creative-studio";
import {
  actionableSelection,
  approvedForFinal,
  BATCH_FILTERS,
  BATCH_PAGE_SIZE,
  batchSummary,
  DEFAULT_BATCH_FILTER,
  filterCounts,
  filterTiles,
  gridTiles,
  isGridActionable,
  liveSelection,
  moveFocus,
  nameList,
  shortcutFor,
  toggleAll,
  toggleSelected,
  undoOf,
  type BatchFilter,
  type GridKey,
} from "@/lib/studio-batch";
import { shownPeaks, shownPeaksUp } from "@/lib/studio-peaks";
import { MAX_FINALS_PER_PRESS, receiptsOf, studioRefusal } from "@/lib/studio-flow";
import { STUDIO_ROUTES } from "@/lib/studio";
import { exportBatchApprovals } from "@/lib/studio-export";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { BATCH_COPY } from "@/lib/studio-batch-copy";
import { cn } from "@/lib/utils";

import { formatInBusinessZone } from "@/lib/zoned-format";
import { PeaksAmount, PeaksText } from "@/components/peaks/peaks-text";
const B = BATCH_COPY;

const tileName = (p: BatchPreview) => p.productTitle ?? p.headline ?? `Preview ${p.index + 1}`;
const creativeHref = (creativeId: string) => `${STUDIO_ROUTES.home}/c/${encodeURIComponent(creativeId)}`;
const dateLabel = (iso: string | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? formatInBusinessZone(d, undefined, { day: "numeric", month: "short" }) : "";
};

export interface BatchTileProps {
  preview: BatchPreview;
  selected: boolean;
  focusable: boolean;
  canMake: boolean;
  onSelect: () => void;
  onHeart: () => void;
  onSkip: () => void;
  /** A bulk change is on its way: one at a time, so every answer is heard. */
  pending: boolean;
}

/**
 * One product's best preview: the picture, a select box, the product and headline, and three plain buttons (Approve, Not for me, Open). The tile itself takes focus (one tab
 * stop for the whole grid, arrow keys move between tiles), so a person can work the grid from the keyboard.
 */
export function BatchTile({ preview: p, selected, focusable, canMake, onSelect, onHeart, onSkip, pending }: BatchTileProps) {
  const name = tileName(p);
  const actionable = isGridActionable(p);
  const off = !canMake || !actionable || pending;
  return (
    <div
      role="group"
      aria-label={name}
      data-slot="studio-batch-tile"
      data-selected={selected}
      data-tile-id={p.id}
      tabIndex={focusable ? 0 : -1}
      className={cn("flex h-full flex-col overflow-hidden rounded-lg border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring", selected && "border-primary ring-2 ring-primary")}
    >
      <div className="relative aspect-4/5 w-full bg-muted">
        {p.thumbUrl ? <MediaImage src={p.thumbUrl} alt={[p.productTitle, p.headline].filter(Boolean).join(": ")} width={256} height={320} className="size-full object-cover" /> : null}
        <Checkbox checked={selected} disabled={!actionable} onCheckedChange={onSelect} aria-label={B.selectTile(name)} className="absolute start-2 top-2 size-6 bg-background" />
        {p.finalEnded && p.state !== "final_blocked" && p.state !== "final_failed" ? (
          <Badge className="absolute end-2 top-2">{STUDIO_COPY.shortlist.chip.made}</Badge>
        ) : (
          p.liked && <Badge className="absolute end-2 top-2">{B.approvedBadge}</Badge>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-2">
        <div className="min-w-0">
          {p.productTitle && <p className="truncate text-sm font-medium">{p.productTitle}</p>}
          {p.lapsed ? <Badge variant="secondary">{B.changedBadge}</Badge> : p.headline && <p className="truncate text-xs text-muted-foreground">“{p.headline}”</p>}
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant={p.liked ? "default" : "outline"} className="h-11 sm:h-8" aria-pressed={p.liked} aria-label={B.heart(name)} disabled={off} onClick={onHeart}>
            <Heart aria-hidden="true" className={cn("size-4", p.liked && "fill-current")} />
            {p.liked ? B.approvedAction : B.approveAction}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-11 sm:h-8" aria-label={B.skip(name)} disabled={off} onClick={onSkip}>
            {B.skipAction}
          </Button>
          <Button asChild size="sm" variant="ghost" className="h-11 sm:h-8">
            <Link href={creativeHref(p.creativeId)} aria-label={B.openLabel(name)}>
              {B.open}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The three numbers over the grid. */
function SummaryTiles({ batch, peaks, cap }: { batch: BatchView; peaks: number | undefined; cap: number }) {
  const s = batchSummary(batch);
  const T = B.tiles;
  const failedNames = (batch.failed ?? []).map((f) => f.productTitle ?? "").filter(Boolean);
  return (
    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3" data-slot="studio-batch-tiles">
      <div className="rounded-lg border bg-card p-3">
        <dt className="text-xs text-muted-foreground">{T.waiting.label}</dt>
        <dd className="text-2xl font-semibold tabular-nums">{s.waiting}</dd>
        <dd className="text-xs text-muted-foreground">
          {T.waiting.of(s.ready)} · {T.waiting.hint}
        </dd>
      </div>
      <div className="rounded-lg border bg-card p-3">
        <dt className="text-xs text-muted-foreground">{T.approved.label}</dt>
        <dd className="text-2xl font-semibold tabular-nums">{s.approved}</dd>
        <dd className="text-xs text-muted-foreground">
          {T.approved.hint}
          {peaks !== undefined && s.approved > 0 ? <PeaksText>{` · ${s.approved > cap ? T.approved.forFirst(shownPeaks(peaks), cap, s.approved) : T.approved.forAll(shownPeaks(peaks), s.approved)}`}</PeaksText> : ""}
        </dd>
      </div>
      <div className="rounded-lg border bg-card p-3">
        <dt className="text-xs text-muted-foreground">{T.failed.label}</dt>
        <dd className="text-2xl font-semibold tabular-nums">{s.failed}</dd>
        <dd className="text-xs text-muted-foreground">
          {T.failed.hint}
          {failedNames.length > 0 ? ` · ${nameList(failedNames, 2)}` : ""}
        </dd>
      </div>
    </dl>
  );
}

export interface BatchGridViewProps {
  batch: BatchView;
  canMake: boolean;
  /** "coming_soon": the count shows, the button reads that Make final opens soon and there is no price. */
  final: "on" | "coming_soon" | "unknown";
  finalQuote: { state: "loading" | "quote" | "unavailable"; peaks?: number; free?: boolean };
  left: number | null;
  pending: boolean;
  onAction: (op: BatchOp, ids: string[]) => void;
  onSkip: (ids: string[]) => void;
  onMakeFinal: () => void;
  onRetryQuote: () => void;
  lastBulk: { op: BatchOp; ids: string[]; likedBefore?: string[] } | null;
  onUndo: () => void;
  /** Some of the last press could not change: they were left as they were; Try again repeats it. */
  partialFail?: { count: number; onRetry: () => void } | null;
  /** Download every decision (free, a viewer may use it too). */
  onExport: () => void;
  exporting: boolean;
  /** The products that did not work, each with its own Try it again (needs hooks, so the screen supplies them). */
  failedRows?: React.ReactNode;
  /** The details under the grid: more products, earlier batches. */
  extras?: React.ReactNode;
}

/**
 * Approve many at once (design: studio-batch). Opens on what is waiting. Approving (free) and making finals (Peaks) are two separate lines, each with its own count, in one card that
 * stays at the bottom of the screen on a phone. Every Peaks figure is the api's quote of the approved ones: nothing here knows a price.
 */
export function BatchGridView(p: BatchGridViewProps) {
  const { batch } = p;
  const mobile = useIsMobile();
  const [filter, setFilter] = useState<BatchFilter>(DEFAULT_BATCH_FILTER);
  const [pages, setPages] = useState(1);
  const [selectedRaw, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [active, setActive] = useState(0);
  const [help, setHelp] = useState(false);
  const gridRef = useRef<HTMLUListElement>(null);

  const all = gridTiles(batch);
  const counts = filterCounts(all);
  const matching = filterTiles(all, filter);
  const visible = matching.slice(0, pages * BATCH_PAGE_SIZE);
  const selected = liveSelection(all, selectedRaw);
  // Only what is on screen: a tile hidden by the filter or the page is never changed by a press the person cannot see the effect of.
  const picked = actionableSelection(visible, selected);
  const approved = approvedForFinal(all);
  // One press makes at most MAX_FINALS_PER_PRESS finals: the button, its price and its names are for those, and a longer list says so.
  const batchOfFinals = approved.slice(0, MAX_FINALS_PER_PRESS);
  const columns = mobile ? 2 : 4;
  const makingMore = batch.status === "making";
  const pendingTiles = makingMore ? Math.max(0, batch.products - batch.done) : 0;
  const undoable = p.lastBulk ? undoOf(p.lastBulk.op) : null;
  const finalizing = all.some((t) => t.state === "finalizing");
  const allDone = !makingMore && all.length > 0 && counts.waiting === 0 && approved.length === 0 && !finalizing && batch.failedProducts === 0;
  const selectable = visible.filter(isGridActionable).length;

  const focusTile = (i: number) => {
    setActive(i);
    const id = visible[i]?.id;
    if (id) gridRef.current?.querySelector<HTMLElement>(`[data-tile-id="${id}"]`)?.focus();
  };

  const act = (op: BatchOp, ids: string[]) => {
    if (ids.length === 0) return;
    if (op === "reject") {
      p.onSkip(ids);
      return;
    }
    p.onAction(op, ids);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const target = e.target as HTMLElement;
    // Only when the tile itself has focus: a key typed on its checkbox or buttons is theirs.
    if (!target.matches('[data-slot="studio-batch-tile"]')) return;
    const i = visible.findIndex((t) => t.id === target.dataset.tileId);
    if (i < 0) return;
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      focusTile(moveFocus(i, e.key as GridKey, columns, visible.length));
      return;
    }
    const action = shortcutFor(e);
    if (!action) return;
    e.preventDefault();
    const here = visible[i]!;
    // With a selection the keys act on it; with none they act on the tile in focus.
    const ids = picked.length > 0 ? picked : isGridActionable(here) ? [here.id] : [];
    if (p.pending && action !== "select" && action !== "help") return;
    if (action === "select") {
      if (isGridActionable(here)) setSelected(toggleSelected(selected, here.id));
    } else if (action === "approve" && p.canMake) act("approve", ids);
    else if (action === "reject" && p.canMake) act("reject", ids);
    else if (action === "undo" && p.canMake && undoable) p.onUndo();
    else if (action === "help") setHelp((h) => !h);
  };

  if (all.length === 0 && !makingMore) {
    // Every product failed: say so and that nothing was charged, rather than asking the person to wait for previews that will not come.
    if (batch.failedProducts > 0) {
      return (
        <div className="space-y-3" data-slot="studio-batch">
          <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
            <b>{B.failedTitle(batch.failedProducts)}</b> {B.failedHelp}
          </p>
          {p.failedRows}
          {p.extras}
        </div>
      );
    }
    return (
      <div className="space-y-3" data-slot="studio-batch">
        <EmptyState icon={LayoutGrid} title={B.empty.title} description={B.empty.description} />
        {p.extras}
      </div>
    );
  }

  const approvedNames = nameList(batchOfFinals.map(tileName));
  const finalPrice =
    p.final !== "on" || p.finalQuote.state !== "quote" ? null : p.finalQuote.free ? STUDIO_COPY.quote.free.toLowerCase() : p.finalQuote.peaks !== undefined ? `${shownPeaks(p.finalQuote.peaks)} Peaks` : null;

  return (
    <div className="space-y-4 pb-4" data-slot="studio-batch">
      {!p.canMake && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
          {B.viewerBanner}
        </p>
      )}
      <SummaryTiles batch={batch} cap={MAX_FINALS_PER_PRESS} peaks={p.final === "on" && p.finalQuote.state === "quote" && !p.finalQuote.free ? p.finalQuote.peaks : undefined} />

      {makingMore && (
        <section className="space-y-2 rounded-lg border bg-card p-4" aria-label={B.making(batch.done, batch.products)}>
          <p className="text-sm font-medium">{B.making(batch.done, batch.products)}</p>
          <Progress value={Math.round((batch.done / Math.max(batch.products, 1)) * 100)} aria-label={B.making(batch.done, batch.products)} />
          <p className="text-sm text-muted-foreground">{B.makingHelp}</p>
        </section>
      )}
      {batch.failedProducts > 0 && (
        <div className="space-y-2" data-slot="studio-batch-failed">
          <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
            <b>{B.failedTitle(batch.failedProducts)}</b> {B.failedHelp}
          </p>
          {p.failedRows}
        </div>
      )}
      {p.lastBulk?.op === "reject" && undoable && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-sm" data-slot="studio-batch-skipped">
          <span>{B.skippedBanner(p.lastBulk.ids.length)}</span>
          <Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" disabled={p.pending} onClick={p.onUndo}>
            {B.undo}
          </Button>
        </div>
      )}
      {p.partialFail && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 p-3 text-sm" data-slot="studio-batch-partial">
          <b>{B.partialError(p.partialFail.count)}</b>
          <Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" disabled={p.pending} onClick={p.partialFail.onRetry}>
            {B.tryAgain}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={B.filterLabel} className="flex flex-wrap gap-1">
          {BATCH_FILTERS.map((f) => (
            <Button
              key={f}
              type="button"
              size="sm"
              variant={filter === f ? "default" : "outline"}
              aria-pressed={filter === f}
              className="h-11 sm:h-9"
              onClick={() => {
                setFilter(f);
                setPages(1);
                setActive(0);
              }}
            >
              {B.filters[f]} <em className="ms-1 not-italic opacity-80">{counts[f]}</em>
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="h-11 sm:h-9" disabled={selectable === 0} onClick={() => setSelected(toggleAll(visible, selected))}>
            {B.selectAll(selectable)}
          </Button>
          <Button type="button" variant="ghost" className="hidden h-9 md:inline-flex" aria-expanded={help} onClick={() => setHelp((h) => !h)}>
            {B.shortcuts}
          </Button>
        </div>
      </div>
      {help && <p className="rounded-lg border bg-muted/40 p-3 text-sm">{B.shortcutsList}</p>}

      {allDone && filter === "waiting" ? (
        <EmptyState icon={LayoutGrid} title={B.allDone.title} description={B.allDone.description} action={{ label: B.allDone.action, href: "/dashboard/drive?filter=studio" }} />
      ) : matching.length === 0 && (pendingTiles === 0 || filter === "approved") ? (
        <p role="status" className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {B.nothingHere(B.filters[filter])}
        </p>
      ) : (
        <ul ref={gridRef} aria-label={B.region} onKeyDown={onKeyDown} className="grid grid-cols-2 gap-3 md:grid-cols-4" data-slot="studio-batch-grid">
          {visible.map((t, i) => (
            <li key={t.id}>
              <BatchTile
                preview={t}
                selected={selected.has(t.id)}
                focusable={i === Math.min(active, visible.length - 1)}
                canMake={p.canMake}
                onSelect={() => setSelected(toggleSelected(selected, t.id))}
                onHeart={() => act(t.liked ? "clear" : "approve", [t.id])}
                onSkip={() => act("reject", [t.id])}
                pending={p.pending}
              />
            </li>
          ))}
          {filter !== "approved" &&
            Array.from({ length: pendingTiles }, (_, k) => (
              <li key={`pending-${k}`}>
                <PreviewSkeletonTile index={visible.length + k} ratio="4 / 5" />
              </li>
            ))}
        </ul>
      )}

      {matching.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {matching.length > visible.length && (
            <Button type="button" variant="outline" className="h-11" onClick={() => setPages((n) => n + 1)}>
              {B.loadMore(Math.min(BATCH_PAGE_SIZE, matching.length - visible.length))}
            </Button>
          )}
          <p className="text-sm text-muted-foreground">{filter === "waiting" ? B.countWaiting(visible.length, matching.length) : B.count(visible.length, matching.length)}</p>
        </div>
      )}

      <section
        role="region"
        aria-label={B.barLabel}
        data-slot="studio-batch-bar"
        className="z-30 rounded-lg border bg-background p-3 shadow-sm max-md:sticky max-md:bottom-[calc(56px+env(safe-area-inset-bottom))]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium" aria-live="polite">
              {picked.length > 0 ? B.selected(picked.length) : B.nonePicked}
            </p>
            <p className="text-xs text-muted-foreground">{picked.length > 0 ? B.selectedHelp : B.nonePickedHelp}</p>
          </div>
          <Button type="button" className="h-11" aria-label={B.approvePickedLabel(picked.length)} disabled={!p.canMake || picked.length === 0 || p.pending} onClick={() => act("approve", picked)}>
            {B.approvePicked(picked.length)} <span className="opacity-80">· {STUDIO_COPY.quote.free.toLowerCase()}</span>
          </Button>
          <Button type="button" variant="outline" className="h-11" aria-label={B.skipPickedLabel(picked.length)} disabled={!p.canMake || picked.length === 0 || p.pending} onClick={() => act("reject", picked)}>
            {B.skipPicked(picked.length)}
          </Button>
          <Button type="button" variant="ghost" className="h-11" disabled={picked.length === 0} onClick={() => setSelected(new Set())}>
            {B.clear}
          </Button>
          {p.lastBulk && undoable && p.lastBulk.op !== "reject" && (
            <Button type="button" variant="ghost" className="h-11" disabled={p.pending} onClick={p.onUndo}>
              {B.undo}
            </Button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          <div className="min-w-0 flex-1">
            {approved.length > 0 ? (
              <>
                <p className="text-sm font-medium">{approved.length > batchOfFinals.length ? B.approvedCapped(batchOfFinals.length, approved.length) : B.approvedCount(approved.length)}</p>
                <p className="truncate text-xs text-muted-foreground">{approvedNames}</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{B.makeFinalsNone}</p>
            )}
          </div>
          <Button type="button" className="h-11" disabled={p.final !== "on" || !p.canMake || approved.length === 0 || p.finalQuote.state !== "quote"} onClick={p.onMakeFinal}>
            {p.final === "coming_soon" ? B.soon : B.makeFinals(batchOfFinals.length)}
            {finalPrice && <span className="opacity-80"> · <PeaksText>{finalPrice}</PeaksText></span>}
          </Button>
        </div>
        {p.final === "on" && p.canMake && approved.length > 0 && (
          <QuoteBlock
            state={p.finalQuote.state}
            peaks={p.finalQuote.peaks}
            kind="finals"
            units={batchOfFinals.length}
            free={p.finalQuote.free}
            left={p.left}
            help
            className="mt-2"
            onRetry={p.onRetryQuote}
          />
        )}
        {!p.canMake && <p className="mt-2 text-xs text-muted-foreground">{STUDIO_COPY.refusal.askAnEditorToMake}</p>}
      </section>

      {p.extras}
      <ExportDetails exporting={p.exporting} onExport={p.onExport} />
    </div>
  );
}

/** "Keep a record of who approved what": a free spreadsheet of every decision in the batch, whatever is shown above. */
function ExportDetails({ exporting, onExport }: { exporting: boolean; onExport: () => void }) {
  const R = B.record;
  return (
    <details className="rounded-lg border px-3" data-slot="studio-batch-record">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{R.summary}</summary>
      <div className="flex flex-wrap items-center gap-3 pb-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{R.title}</p>
          <p className="text-xs text-muted-foreground">{R.help}</p>
        </div>
        <Button type="button" variant="outline" className="h-11 sm:h-9" disabled={exporting} aria-busy={exporting} onClick={onExport}>
          <Download className="size-4" aria-hidden="true" />
          {exporting ? B.exportApprovals.working : R.button} {!exporting && <span className="opacity-80">· {R.free}</span>}
        </Button>
      </div>
    </details>
  );
}

/** One product that did not work: its name, and Try it again with the price of that press (the same quoted press the plan uses). */
export function FailedProductRow({ creativeId, name, count, canMake }: { creativeId: string; name: string; count: number; canMake: boolean }) {
  const press = usePress();
  const qc = useQueryClient();
  // The quote and the press carry the same count (the plan's own), so the receipt that was shown is the one that is honoured.
  const quote = usePressQuote(creativeId, "previews", count, canMake);
  const left = usePeaksLeft();
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const peaks = quote.quote?.totalPeaks;
  const qState: QuoteBlockState = quote.quote ? "quote" : quote.unavailable ? "unavailable" : "loading";
  const retry = () => {
    setError(undefined);
    press.mutate(
      { id: creativeId, kind: "previews", count, receipts: receiptsOf(quote.quote) },
      {
        onSuccess: () => {
          setStarted(true);
          void qc.invalidateQueries({ queryKey: [FLOW_KEYS.batch] });
          toast(B.failedStart);
        },
        onError: (e) => setError(studioRefusal(e, "Making previews").text),
      },
    );
  };
  return (
    <div role={error ? "alert" : "status"} className="space-y-2 rounded-lg border p-3 text-sm" data-slot="studio-batch-failed-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0">
          <b>{B.failedRow(name)}</b> {error ?? (started ? B.failedStart : quote.notReleased ? B.failedSoon : B.failedHelp)}
        </span>
        <Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" disabled={!canMake || started || quote.notReleased || press.isPending || !quote.quote} aria-busy={press.isPending} onClick={retry}>
          {B.failedTry}
          {peaks !== undefined && <span className="opacity-80"> · up to <PeaksAmount>{shownPeaksUp(peaks)} Peaks</PeaksAmount></span>}
        </Button>
      </div>
      {canMake && !started && !quote.notReleased && <QuoteBlock state={qState} peaks={quote.quote?.totalPeaks} kind="previews" units={count} left={left} onRetry={() => void quote.refetch()} />}
    </div>
  );
}

/** "Earlier batches": the business's newest batches, each a link. A failed read says so, never "none yet". */
function EarlierBatches({ currentId }: { currentId: string }) {
  const [open, setOpen] = useState(false);
  // Fetched when the details are opened, not on every visit to the page.
  const q = useRecentBatches(open);
  const E = B.earlier;
  const others = (q.data?.batches ?? []).filter((b) => b.id !== currentId);
  return (
    <details className="rounded-lg border px-3" data-slot="studio-batch-earlier" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{E.summary}</summary>
      <div className="pb-3">
        {open && q.isPending && !q.data && <Skeleton className="h-10 rounded-md" aria-busy="true" />}
        {q.isError && (
          <p role="alert" className="text-sm">
            {E.error}{" "}
            <Button type="button" variant="link" className="h-auto p-0" onClick={() => void q.refetch()}>
              {B.tryAgain}
            </Button>
          </p>
        )}
        {q.data && others.length === 0 && <p className="text-sm text-muted-foreground">{E.none}</p>}
        {others.length > 0 && (
          <ul className="divide-y">
            {others.map((b) => (
              <li key={b.id}>
                <Link href={`${STUDIO_ROUTES.home}/batches/${b.id}`} className="flex min-h-11 items-center justify-between gap-2 text-sm underline-offset-2 hover:underline">
                  <span>{E.line(b.products, dateLabel(b.createdAt))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** The batch screen: the read, the bulk actions, the one quote for the approved ones, and the Make final sheet. */
export function BatchScreen({ id }: { id: string }) {
  const q = useBatch(id);
  const qc = useQueryClient();
  const bulk = useBatchAction(id);
  const { canMake } = useStudioAbilities();
  const availability = useStudioAvailability();
  const left = usePeaksLeft();
  const [skipIds, setSkipIds] = useState<string[] | null>(null);
  const [lastBulk, setLastBulk] = useState<{ op: BatchOp; ids: string[]; likedBefore?: string[] } | null>(null);
  const [partial, setPartial] = useState<{ op: BatchOp; ids: string[]; count: number; reasons?: string[]; isUndo: boolean; reapprove?: string[] } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [offNow, setOffNow] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const batch = q.data;
  const approved = batch ? approvedForFinal(gridTiles(batch)) : [];
  const final: "on" | "coming_soon" | "unknown" = availability.loading ? "unknown" : availability.capabilities.final === "on" && !offNow ? "on" : "coming_soon";
  const quote = useFinalPrice(
    approved.slice(0, MAX_FINALS_PER_PRESS).map((t) => ({ creativeId: t.creativeId, previewId: t.id, ad: t.ad })),
    final === "on" && canMake && approved.length > 0,
  );

  const back = (
    <p className="text-sm">
      <Link href={STUDIO_ROUTES.home} className="underline underline-offset-2">
        ‹ {B.back}
      </Link>
    </p>
  );

  if (q.isPending && q.errorUpdatedAt === 0) {
    return <Skeleton aria-busy="true" aria-label={B.region} className="h-80 rounded-lg" />;
  }
  if (!batch) {
    if (q.error instanceof ApiError && q.error.status === 404) {
      return (
        <div className="space-y-3">
          {back}
          <EmptyState icon={LayoutGrid} title={B.notFound.title} description={B.notFound.description} action={{ label: B.back, href: STUDIO_ROUTES.home }} />
        </div>
      );
    }
    // Loading and failing are different states: the read failed, nothing was changed.
    return (
      <div className="space-y-3">
        {back}
        <QueryError what={B.error} onRetry={() => void q.refetch()} />
        <p className="text-sm text-muted-foreground">{B.errorNothingChanged}</p>
      </div>
    );
  }

  const exportNow = async () => {
    // The ref, not the disabled button, is what stops a double press: two clicks can land before the next render.
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const result = await exportBatchApprovals(id);
      if (result.ok) toast(B.exportApprovals.done);
      else toast.error(result.message);
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const run = (op: BatchOp, ids: string[], reasons?: string[], isUndo = false, reapprove?: string[]) => {
    setPartial(null);
    bulk.mutate(
      { op, previewIds: ids, ...(reasons ? { reasons } : {}) },
      {
        onSuccess: (r) => {
          // Try again repeats only what did not change (the api names them), with the same reasons and the same meaning (an undo stays an undo).
          if (r.skipped > 0) setPartial({ op, ids: r.unchanged && r.unchanged.length > 0 ? r.unchanged : ids, count: r.skipped, ...(reasons ? { reasons } : {}), isUndo, ...(reapprove ? { reapprove } : {}) });
          if (isUndo) {
            setLastBulk(null);
            toast(B.undone);
            // A preview that was approved before "Not for me" gets its heart back, not just its place.
            const back = reapprove?.filter((pid) => !r.unchanged?.includes(pid)) ?? [];
            if (back.length > 0) bulk.mutate({ op: "approve", previewIds: back });
            return;
          }
          // Only the previews this press actually changed can be taken back: one that was already hearted before an approve keeps its heart when the press is undone.
          const changed = ids.filter((pid) => {
            if (r.unchanged?.includes(pid)) return false;
            const t = batch.previews.find((x) => x.id === pid);
            if (!t) return false;
            return op === "approve" ? !t.liked : op === "clear" ? t.liked : true;
          });
          const likedBefore = op === "reject" ? changed.filter((pid) => batch.previews.find((x) => x.id === pid)?.liked) : [];
          setLastBulk(undoOf(op) && changed.length > 0 ? { op, ids: changed, ...(likedBefore.length > 0 ? { likedBefore } : {}) } : null);
          // A toast is a live region: the answer is heard once it is true, not before.
          toast(op === "reject" ? B.rejectedDone(r.updated) : op === "approve" ? B.approvedDone(r.updated) : B.clearedDone(r.updated));
        },
        onError: (e) => toast.error(studioRefusal(e).text),
      },
    );
  };

  const items: ShortlistItem[] = approved.slice(0, MAX_FINALS_PER_PRESS).map((t) => ({
    creativeId: t.creativeId,
    previewId: t.id,
    state: "shortlisted",
    headline: t.headline ?? "",
    productTitle: t.productTitle,
    thumbUrl: t.thumbUrl,
    likedAt: null,
    lapsed: false,
    waitingLong: false,
    ad: t.ad,
  }));

  // After a reload the page still offers to put the previews set aside back: the api names them.
  const shownBulk = lastBulk ?? ((batch.skipped?.length ?? 0) > 0 ? { op: "reject" as const, ids: (batch.skipped ?? []).map((x) => x.id) } : null);
  const failed = batch.failed ?? [];
  const retryable = failed.filter((f) => f.canRetry);
  const stuck = failed.filter((f) => !f.canRetry);
  const failedRows =
    failed.length > 0 ? (
      <div className="space-y-2">
        {retryable.slice(0, 5).map((f) => (
          <FailedProductRow key={f.creativeId} creativeId={f.creativeId} name={f.productTitle ?? "A product"} count={f.count ?? 4} canMake={canMake} />
        ))}
        {retryable.length > 5 && <p className="text-sm text-muted-foreground">{B.failedMore(retryable.length - 5)}</p>}
        {stuck.length > 0 && (
          <p role="status" className="rounded-lg border p-3 text-sm" data-slot="studio-batch-failed-stuck">
            {B.failedNoRetry(nameList(stuck.map((f) => f.productTitle ?? "A product")))}
          </p>
        )}
      </div>
    ) : null;

  return (
    <div className="space-y-4">
      {back}
      <p className="text-sm text-muted-foreground">{B.summary(batch.products, dateLabel(batch.createdAt))}</p>
      <BatchGridView
        batch={batch}
        canMake={canMake}
        final={final}
        finalQuote={{ state: quote.quote ? "quote" : quote.unavailable ? "unavailable" : "loading", peaks: quote.quote?.peaks, free: quote.quote?.free }}
        left={left}
        pending={bulk.isPending}
        lastBulk={shownBulk}
        partialFail={partial ? { count: partial.count, onRetry: () => run(partial.op, partial.ids, partial.reasons, partial.isUndo, partial.reapprove) } : null}
        onAction={(op, ids) => run(op, ids)}
        onSkip={(ids) => setSkipIds(ids)}
        onExport={() => void exportNow()}
        exporting={exporting}
        onUndo={() => {
          const inverse = shownBulk ? undoOf(shownBulk.op) : null;
          if (shownBulk && inverse) run(inverse, shownBulk.ids, undefined, true, shownBulk.likedBefore);
        }}
        onMakeFinal={() => setSheetOpen(true)}
        onRetryQuote={() => void qc.invalidateQueries({ queryKey: ["peaks-quote"] })}
        failedRows={failedRows}
        extras={
          <>
            <details className="rounded-lg border px-3" data-slot="studio-batch-more">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{B.more.summary}</summary>
              <div className="flex flex-wrap items-center gap-3 pb-3">
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">{B.more.help}</p>
                <MakeForSeveralButton label={B.more.open} onPress={() => setMoreOpen(true)} />
              </div>
            </details>
            <EarlierBatches currentId={id} />
          </>
        }
      />
      {moreOpen && <BatchStartFlow open onClose={() => setMoreOpen(false)} />}
      <NotForMeDialog
        open={skipIds !== null}
        onOpenChange={(o) => !o && setSkipIds(null)}
        pending={bulk.isPending}
        onConfirm={(reasons) => {
          if (!skipIds) return;
          run("reject", skipIds, reasons);
          setSkipIds(null);
        }}
      />
      <MakeFinalSheet open={sheetOpen} onOpenChange={setSheetOpen} items={items} onNotReleased={() => setOffNow(true)} />
    </div>
  );
}
