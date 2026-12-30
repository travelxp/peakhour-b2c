"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MediaImage } from "@/components/shared/media-image";
import { QuoteBlock, usePeaksLeft, useStudioNoPlan, WhyTheseSizes, type QuoteBlockState } from "@/components/studio/studio-quote";
import { RefusalNote } from "@/components/studio/refusal-note";
import { ComingSoon } from "@/components/studio/coming-soon";
import { useFinalPrice, type PriceItem } from "@/hooks/use-final-price";
import { wordsStuck } from "@/lib/studio-stuck";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuth } from "@/providers/auth-provider";
import { isOnItsWay, useOnItsWay } from "@/lib/studio-on-the-way";
import { FLOW_KEYS, useMakeFinals, useShortlist, useStudioAbilities } from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { ApiError } from "@/lib/api";
import { studioApi, type CreativeView, type ShortlistItem } from "@/lib/api/creative-studio";
import { shownPeaks } from "@/lib/studio-peaks";
import { STUDIO_COPY } from "@/lib/studio-copy";
import {
  chosenForFinal,
  isEligibleForFinal,
  MAX_FINALS_PER_PRESS,
  STUDIO_PATHS,
  studioRefusal,
  type StudioRefusal,
} from "@/lib/studio-flow";
import { cn } from "@/lib/utils";
import { PeaksAmount, PeaksText } from "@/components/peaks/peaks-text";

const S = STUDIO_COPY.shortlist;

/** A value that follows `value` after it has held still for `ms` (the bar's price is asked 300 ms after the count settles). */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * A designed ad whose words are set again in a real font first is charged for that too, once each. ★The merchant sees the whole total before pressing, and the words'
 * receipt goes with the press.
 */
/**
 * The most of `items` the balance covers, each at its own price, those with no words to set first. Undefined when that is none, or all of them.
 */
function affordable<T extends PriceItem>(items: T[], left: number | undefined, final: number | undefined, words: number): T[] | undefined {
  if (left === undefined || final === undefined) return undefined;
  let sum = 0;
  const take: T[] = [];
  const set = (i: T) => !!i.ad?.needsReset && !wordsStuck(i.ad);
  for (const i of [...items].sort((a, b) => Number(set(a)) - Number(set(b)))) {
    sum += final + (set(i) ? words : 0);
    if (sum > left) break;
    take.push(i);
  }
  return take.length >= 1 && take.length < items.length ? take : undefined;
}

export interface MakeFinalBarViewProps {
  count: number;
  /** "coming_soon": the count still shows, the button reads "Final opens soon" (off) and there is no price. "unknown": still being read: no price, no claim. */
  final: "on" | "coming_soon" | "unknown";
  quote: { state: QuoteBlockState; peaks?: number; free?: boolean };
  canMake: boolean;
  onMake: () => void;
}

/**
 * The Make final bar (UX spec S9): "{n} shortlisted" (a link to the Shortlist), the price with the "Why these sizes?" help, and Make final.
 * A sticky bar above the tab bar on a phone. While final is not available it shows the count and "Final opens soon", never a price.
 */
export function MakeFinalBarView({ count, final, quote, canMake, onMake }: MakeFinalBarViewProps) {
  // A1: no active plan: no price on the bar and Make is held (a free step keeps its word and its button).
  const noPlan = useStudioNoPlan() && !quote.free;
  return (
    <div
      role="region"
      aria-label={S.makeFinal}
      data-slot="studio-make-final-bar"
      className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-30 border-t bg-background px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] md:bottom-0 md:start-(--sidebar-width,0px)"
    >
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href={STUDIO_PATHS.shortlist} className="text-sm font-semibold underline-offset-2 hover:underline">
            {S.barCount(count)}
          </Link>
          {final === "on" && quote.state === "quote" && !noPlan && (
            <p className="flex items-center text-sm text-muted-foreground">
              {quote.free ? STUDIO_COPY.quote.free : <PeaksAmount>{`${shownPeaks(quote.peaks ?? 0)} Peaks`}</PeaksAmount>}
              <WhyTheseSizes />
            </p>
          )}
          {final === "on" && quote.state === "loading" && (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {STUDIO_COPY.quote.loading}
            </p>
          )}
          {final === "on" && quote.state === "unavailable" && <p className="text-sm text-muted-foreground">{STUDIO_COPY.quote.unavailable}</p>}
        </div>
        <Button type="button" className="h-12 min-w-36" disabled={final !== "on" || !canMake || noPlan} onClick={onMake}>
          {final === "coming_soon" ? S.finalSoon : S.makeFinal}
        </Button>
      </div>
      {!canMake && final === "on" && <p className="mx-auto mt-1 max-w-3xl text-xs text-muted-foreground">{STUDIO_COPY.refusal.askAnEditorToMake}</p>}
    </div>
  );
}

export interface Stopped {
  item?: ShortlistItem;
  line: string;
}

/** One creative as read just before a press: what is there now, or why it could not be read. */
interface Read {
  view?: CreativeView;
  error?: unknown;
}

/** ★WHETHER A PRESS MAY GO, asked in one place by the button, every "Try again" and the press itself: nothing is bought without the whole price on show. */
export function mayPress(p: { count: number; state: QuoteBlockState; noPlan: boolean; pending: boolean; wordsMissing: boolean }): boolean {
  return p.count > 0 && p.count <= MAX_FINALS_PER_PRESS && p.state === "quote" && !p.noPlan && !p.pending && !p.wordsMissing;
}

export interface MakeFinalSheetViewProps {
  items: ShortlistItem[];
  selected: ReadonlySet<string>;
  onToggle: (previewId: string) => void;
  /** "off": Make final switched off while the sheet was open: the designed card, no price, no error. */
  final: "on" | "off";
  quote: { state: QuoteBlockState; peaks?: number; free?: boolean };
  left: number | null;
  pending: boolean;
  refusal?: StudioRefusal;
  /** An item among the ticked has its words set again first. */
  resets?: boolean;
  /** The ads already being bought: shown as on their way, and not to be ticked. */
  onItsWay?: (previewId: string) => boolean;
  /** ...and the receipt for that price is not in hand. */
  wordsMissing?: boolean;
  /** Why nothing was bought: a ticked designed ad with a change that was not saved, or one that is not as it was shown. `item`: the one to open. */
  stopped?: Stopped;
  /** "Edit this one" was pressed. */
  onEdit?: () => void;
  makeInstead?: { label: string; onPress: () => void };
  /** The Peaks ran short part way: how many were started, and the rest were not. */
  startedShort?: number;
  onConfirm: () => void;
  onCancel: () => void;
  /** After "the price changed": drop the sentence; the price is already being asked again. */
  onClearRefusal: () => void;
}

/**
 * The choose sheet (UX spec S9, S10): the shortlisted previews, all ticked, untick to leave one out; the price for the ticked count with
 * the contract stated once (made from the exact preview, a final that doesn't match is not shown and not charged). Finals from one press are
 * made one after another.
 */
export function MakeFinalSheetView(p: MakeFinalSheetViewProps) {
  const n = p.selected.size;
  // A1: no active plan: no figure on the confirm button and the confirm is held (a free step keeps its word and its button).
  const sheetNoPlan = useStudioNoPlan() && !p.quote.free;
  const items = p.items;
  // Nothing left to make, for whatever reason: the reason is said, and there is nothing to buy.
  const nothing = items.length === 0;
  const ready = mayPress({ count: n, state: p.quote.state, noPlan: sheetNoPlan, pending: p.pending, wordsMissing: !!p.wordsMissing });
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-slot="studio-make-final-sheet">
      {p.final === "off" ? (
        <ComingSoon
          title={STUDIO_COPY.refusal.notAvailable("Making a final")}
          description={STUDIO_COPY.comingSoon.previews.description}
          actions={<Button type="button" variant="outline" className="h-11" onClick={p.onCancel}>{S.cancel}</Button>}
        />
      ) : (
        <>
          <ul aria-label={S.list} className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {items.map((it) => (
              <li key={it.previewId} className="flex items-center gap-3 rounded-lg border p-2">
                <Checkbox id={`studio-final-${it.previewId}`} checked={p.selected.has(it.previewId)} disabled={p.pending || p.onItsWay?.(it.previewId)} onCheckedChange={() => p.onToggle(it.previewId)} />
                <Label htmlFor={`studio-final-${it.previewId}`} className="flex min-w-0 flex-1 items-center gap-3 py-1">
                  <span className="size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                    {it.thumbUrl && <MediaImage src={it.thumbUrl} alt="" width={56} height={56} className="size-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{it.headline || S.untitled}</span>
                    {it.productTitle && <span className="block truncate text-xs text-muted-foreground">{it.productTitle}</span>}
                    {p.onItsWay?.(it.previewId) && <span className="block text-xs font-medium">{S.chip.making}</span>}
                  </span>
                </Label>
              </li>
            ))}
          </ul>
          {n === 0 && items.some((i) => !p.onItsWay?.(i.previewId)) && <p className="text-sm text-muted-foreground">{S.selectNone}</p>}
          {nothing && !p.stopped && !p.refusal && p.startedShort === undefined && <p className="text-sm text-muted-foreground">{S.nothingLeft}</p>}
          {n > MAX_FINALS_PER_PRESS && <p className="text-sm text-muted-foreground">{S.tooMany(MAX_FINALS_PER_PRESS)}</p>}
          {n > 0 && n <= MAX_FINALS_PER_PRESS && (
            <QuoteBlock state={p.quote.state} peaks={p.quote.peaks} units={n} kind="finals" free={p.quote.free} left={p.left} help />
          )}
          {p.resets && <p className="text-sm">{S.resetNote}</p>}
          {p.startedShort !== undefined && <p role="status" className="text-sm">{S.shortSome(p.startedShort)}</p>}
          {p.stopped && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                <PeaksText>{p.stopped.line}</PeaksText>
              </span>
              {p.stopped.item && !nothing && (
                <Button asChild variant="outline" className="h-11">
                  <Link href={STUDIO_PATHS.editAd(p.stopped.item.creativeId, p.stopped.item.previewId)} onClick={p.onEdit}>
                    {S.editAd}
                  </Link>
                </Button>
              )}
            </div>
          )}
          {p.refusal && <RefusalNote refusal={p.refusal} onRetry={ready ? p.onConfirm : undefined} onRequote={p.onClearRefusal} makeInstead={p.makeInstead} />}
          <div className="flex gap-2">
            {!nothing && (
              <Button
                type="button"
                className="h-12 flex-1"
                disabled={!ready}
                onClick={p.onConfirm}
              >
                <PeaksText>{n > 0 && n <= MAX_FINALS_PER_PRESS && p.quote.state === "quote" && p.quote.peaks !== undefined && !sheetNoPlan ? S.confirm(shownPeaks(p.quote.peaks)) : S.chooseTitle}</PeaksText>
              </Button>
            )}
            <Button type="button" variant="ghost" className="h-12" onClick={p.onCancel}>
              {S.cancel}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Everything the Make final bar and its choose sheet need: the shortlist, the capability, the quotes and the press. One component so the bar
 * and the Shortlist page's button can open the same sheet and the count and price never disagree.
 */
export function useMakeFinalFlow() {
  const shortlist = useShortlist();
  const availability = useStudioAvailability();
  const { canMake } = useStudioAbilities();
  const eligible = (shortlist.data?.items ?? []).filter(isEligibleForFinal);
  const caps = availability.capabilities.final;
  const [offNow, setOffNow] = useState(false);
  const final: "on" | "coming_soon" | "unknown" = availability.loading ? "unknown" : caps === "on" && !offNow ? "on" : "coming_soon";
  // The bar's price: asked once the count has settled, only while the bar is on screen.
  const settled = useDebounced(eligible.length, 300);
  const barOn = final === "on" && canMake && eligible.length > 0 && settled === eligible.length;
  const barQuote = useFinalPrice(eligible.slice(0, MAX_FINALS_PER_PRESS), barOn);
  return { shortlist, eligible, final, canMake, setOffNow, barQuote, loadingAvailability: availability.loading };
}

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: ShortlistItem[];
  onNotReleased: () => void;
}

/** The choose sheet as a screen mounts it. */
export function MakeFinalSheet(props: SheetProps) {
  // ★EACH OPENING IS A SHEET OF ITS OWN (the key): nothing ticked, refused or said on one is ever seen on the next.
  const [opening, setOpening] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (wasOpen !== props.open) {
    setWasOpen(props.open);
    if (props.open) setOpening((n) => n + 1);
  }
  return <Opening key={opening} {...props} />;
}

function Opening({ open, onOpenChange, items, onNotReleased }: SheetProps) {
  const mobile = useIsMobile();
  const left = usePeaksLeft();
  const make = useMakeFinals();
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [refusal, setRefusal] = useState<StudioRefusal | undefined>();
  const [short, setShort] = useState<number | undefined>();
  const [off, setOff] = useState(false);
  const qc = useQueryClient();
  /** The press whose checks are running. */
  const [checking, setChecking] = useState<number>();
  const [stopped, setStopped] = useState<Stopped>();
  // ★A PRESS THE MERCHANT TOOK BACK BUYS NOTHING. Each press has an id; closing, opening an ad and leaving the page each move it on, and an answer that comes after
  // that acts on no sheet.
  const pressId = useRef(0);
  useEffect(() => () => void pressId.current++, [open]);
  const close = () => {
    pressId.current++;
    onOpenChange(false);
  };
  // All ticked by default; unticking is remembered until the sheet closes. The first MAX_FINALS_PER_PRESS fit one press.
  // Only what is still waiting counts: a preview that left the shortlist since it was ticked (a teammate, a press that started) drops out of the count and the price.
  // An ad already being bought, from this screen or another, is shown as on its way and is not among them.
  const businessId = useAuth().business?._id ?? "";
  const onItsWay = useOnItsWay(qc, businessId);
  const waiting = items.filter((i) => !onItsWay(i.previewId));
  const chosen = chosenForFinal(waiting, picked);
  const selected = new Set(chosen.map((i) => i.previewId));
  const price = useFinalPrice(chosen, open && !off);
  const { reset, finals } = price;
  const quote = price;
  const finalEach = finals.quote && chosen.length > 0 ? (finals.quote.free ? 0 : finals.quote.peaks / chosen.length) : undefined;
  const wordsEach = reset.count > 0 ? (reset.peaks ?? 0) / reset.count : 0;
  const instead = refusal?.code === "CREDITS_EXHAUSTED" ? affordable(chosen, refusal.left, finalEach, wordsEach) : undefined;

  const noPlan = useStudioNoPlan() && !quote.quote?.free;
  const state: QuoteBlockState = quote.quote ? "quote" : quote.unavailable ? "unavailable" : "loading";
  const wordsMissing = reset.count > 0 && !reset.token;
  const pending = make.isPending || checking !== undefined;

  /**
   * ★NOTHING IS BOUGHT PAST A CHANGE, from wherever it is pressed: a designed ad's unsaved edits are saved, then each look is read again. Any one that is not as it was
   * shown stops the whole press and is named, so one changed ad never fails the others without saying why. (Loaded when pressed, not with the page.)
   */
  const check = async (): Promise<Stopped | undefined> => {
    const ads = chosen.filter((i) => i.ad);
    if (ads.length === 0) return undefined;
    const { editorFor } = await import("@/hooks/use-ad-edits");
    const saved = await Promise.all(ads.map((i) => editorFor(qc, i.creativeId, i.previewId).flush()));
    const unsaved = ads.find((_, k) => !saved[k]);
    if (unsaved) {
      const { ADS_COPY } = await import("@/lib/studio-easy-copy");
      return { item: unsaved, line: ADS_COPY.blockedUnsaved(unsaved.headline || S.untitled) };
    }
    // ★Each creative is read on its own: one that is not there names its ad, and does not fail the others without a word.
    const reads = new Map(
      await Promise.all(
        [...new Set(ads.map((i) => i.creativeId))].map(async (id): Promise<[string, Read]> => {
          try {
            return [id, { view: await studioApi.creative(id) }];
          } catch (error) {
            return [id, { error }];
          }
        }),
      ),
    );
    const isGone = (e: unknown) => e instanceof ApiError && e.status === 404;
    const missing = ads.find((i) => isGone(reads.get(i.creativeId)!.error));
    if (missing) return { line: `${missing.headline || S.untitled}: ${STUDIO_COPY.refusal.gone}` };
    // Any other read that failed: nothing is known, so it is tried again.
    for (const r of reads.values()) if (r.error) throw r.error;
    let priceChanged = false;
    for (const item of ads) {
      const look = reads.get(item.creativeId)!.view?.previews.find((x) => x.id === item.previewId);
      const named = (why: string) => `${item.headline || S.untitled}: ${why}`;
      // The heart lapsed (a link approval ended): it is the merchant's to give again.
      if (look && (look.state === "ready" || (look.state === "shortlisted" && !look.liked))) return { line: named(STUDIO_COPY.refusal.notApproved) };
      if (look?.state !== "shortlisted") return { line: named(look?.state === "finalizing" ? STUDIO_COPY.refusal.alreadyRunning : STUDIO_COPY.refusal.conflict) };
      if (wordsStuck(look.ad)) return { item, line: named(look.ad!.finalRefused!.message) };
      // The words are set again, at their price, for an ad that did not need it when the price was shown (or the other way round).
      if (!!look.ad?.needsReset !== (!!item.ad?.needsReset && !wordsStuck(item.ad))) priceChanged = true;
    }
    return priceChanged ? { line: STUDIO_COPY.refusal.priceChangedNoFigure } : undefined;
  };

  const confirm = async () => {
    if (!mayPress({ count: chosen.length, state, noPlan, pending, wordsMissing })) return;
    const mine = ++pressId.current;
    const gone = () => pressId.current !== mine;
    setRefusal(undefined);
    setStopped(undefined);
    setChecking(mine);
    // What is on the sheet, and its price, are read again.
    const reread = () => {
      for (const key of [FLOW_KEYS.shortlist, FLOW_KEYS.batch, FLOW_KEYS.creative]) void qc.invalidateQueries({ queryKey: [key] });
    };
    let stop: Stopped | undefined;
    try {
      stop = await check();
    } catch (e) {
      // ★A check that could not be made is not a yes: nothing is bought, and it can be tried again.
      if (!gone()) {
        reread();
        setRefusal(studioRefusal(e, "Making a final"));
      }
      return;
    } finally {
      setChecking((c) => (c === mine ? undefined : c));
    }
    if (gone()) return;
    // Another screen bought one of these while they were being checked.
    if (!stop && chosen.some((i) => isOnItsWay(qc, businessId, i.previewId))) stop = { line: STUDIO_COPY.refusal.alreadyRunning };
    if (stop) {
      reread();
      return setStopped(stop);
    }
    // ★An answer is the sheet's only while the press is still its own. After that the merchant hears it as a toast, and nothing open is closed or marked.
    void make
      .mutateAsync({ items: chosen.map((i) => ({ creativeId: i.creativeId, previewId: i.previewId })), quoteToken: quote.quote?.token, ...(reset.token ? { wordsToken: reset.token } : {}) })
      .then(
        (r) => {
          // An ad whose words are being set first is started too: its final follows by itself.
          const started = r.finals.length + (r.opening?.length ?? 0);
          if (r.refused) {
            // With the sheet closed the toast is all there is: it says what was not started too.
            if (gone()) toast(`${S.started(started)} ${S.shortSome(started)}`);
            else {
              setShort(started);
              toast(S.started(started));
            }
            return;
          }
          toast.success(S.started(started));
          if (!gone()) close();
        },
        (e) => {
          const r = studioRefusal(e, "Making a final");
          // Switched off is true of the whole screen, whichever sheet heard it.
          if (r.tone === "not_released") onNotReleased();
          // ★Already being made is not a failure: it is said as it is, with nothing to try again.
          const already = r.code === "ACT_ALREADY_RUNNING";
          if (gone()) {
            if (already) toast(r.text);
            else toast.error(r.text);
          } else if (r.tone === "not_released") setOff(true);
          else if (already) setStopped({ line: r.text });
          else setRefusal(r);
        },
      );
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(o) : close())}
    >
      <SheetContent side={mobile ? "bottom" : "right"} className={cn("gap-3 p-4", mobile ? "h-[92dvh]" : "sm:max-w-lg")} {...(items.length === 0 ? { "aria-describedby": undefined } : {})}>
        <SheetHeader className="p-0">
          <SheetTitle>{S.chooseTitle}</SheetTitle>
          {items.length > 0 && <SheetDescription>{S.chooseDescription}</SheetDescription>}
        </SheetHeader>
        <MakeFinalSheetView
          items={items}
          selected={selected}
          onToggle={(id) => {
            const next = new Set(selected);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            setPicked(next);
            setRefusal(undefined);
            setStopped(undefined);
          }}
          final={off ? "off" : "on"}
          onItsWay={onItsWay}
          quote={{ state, peaks: quote.quote?.peaks, free: quote.quote?.free }}
          left={left}
          pending={pending}
          stopped={stopped}
          onEdit={close}
          refusal={refusal}
          resets={reset.count > 0}
          wordsMissing={wordsMissing}
          makeInstead={
            instead !== undefined
              ? {
                  label: STUDIO_COPY.refusal.makeInstead(instead.length, instead.length === 1 ? "final" : "finals"),
                  onPress: () => {
                    setPicked(new Set(instead.map((i) => i.previewId)));
                    setRefusal(undefined);
                  },
                }
              : undefined
          }
          startedShort={short}
          onConfirm={confirm}
          onCancel={close}
          onClearRefusal={() => setRefusal(undefined)}
        />
        <SheetFooter className="p-0 pb-[env(safe-area-inset-bottom)]" />
      </SheetContent>
    </Sheet>
  );
}

/**
 * The Make final bar, mounted once by the Studio layout (UX spec S9). It is on screen only when something is waiting to be made final, and
 * never over the plan screen, which has its own price and button. The price is asked of the bar while it is on screen.
 */
export function MakeFinalBar() {
  const pathname = usePathname();
  const flow = useMakeFinalFlow();
  const [open, setOpen] = useState(false);
  // The plan screen has its own price and button, and the batch grid has its own bar for its approved ones.
  const onPlan = pathname.startsWith("/dashboard/studio/new") || pathname.startsWith("/dashboard/studio/batches");
  // The Shortlist page carries its own "Make final" with its price, so a second bar would be the "two make-final bars" the redesign removes.
  const onShortlist = pathname.startsWith("/dashboard/studio/shortlist");
  // The simple Make page has its own two priced buttons and no third.
  const onSimple = pathname === "/dashboard/studio";
  // ★An open sheet stays when nothing is left to make: it is saying why.
  const waiting = flow.eligible.length > 0;
  if (onPlan || onShortlist || onSimple || (!waiting && !open)) return null;
  const quote = flow.barQuote;
  return (
    <>
      {waiting && (
        <>
          <div aria-hidden="true" className="h-24 md:h-20" />
          <MakeFinalBarView
            count={flow.eligible.length}
            final={flow.final}
            quote={{
              state: quote.quote ? "quote" : quote.unavailable ? "unavailable" : "loading",
              peaks: quote.quote?.peaks,
              free: quote.quote?.free,
            }}
            canMake={flow.canMake}
            onMake={() => setOpen(true)}
          />
        </>
      )}
      <MakeFinalSheet open={open} onOpenChange={setOpen} items={flow.eligible} onNotReleased={() => flow.setOffNow(true)} />
    </>
  );
}
