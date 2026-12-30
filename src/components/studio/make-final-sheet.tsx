"use client";

// ★Its own file: the Make final bar is on every Studio screen and loads this only when pressed, within the bundle budget.

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { MediaImage } from "@/components/shared/media-image";
import { QuoteBlock, usePeaksLeft, useStudioNoPlan, type QuoteBlockState } from "@/components/studio/studio-quote";
import { RefusalNote } from "@/components/studio/refusal-note";
import { ComingSoon } from "@/components/studio/coming-soon";
import { useFinalPrice, type PriceItem } from "@/hooks/use-final-price";
import type { Stopped } from "@/lib/studio-final-check";
import { wordsStuck } from "@/lib/studio-stuck";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuth } from "@/providers/auth-provider";
import { isOnItsWay, useOnItsWay } from "@/lib/studio-on-the-way";
import { FLOW_KEYS, useMakeFinals } from "@/hooks/use-studio-flow";
import type { ShortlistItem } from "@/lib/api/creative-studio";
import { shownPeaks } from "@/lib/studio-peaks";
import { STUDIO_COPY } from "@/lib/studio-copy";
import {
  chosenForFinal,
  MAX_FINALS_PER_PRESS,
  STUDIO_PATHS,
  endedIds,
  gotNoAnswer,
  NO_ANSWER,
  runningIn,
  studioRefusal,
  type StudioRefusal,
} from "@/lib/studio-flow";
import { cn } from "@/lib/utils";
import { PeaksText } from "@/components/peaks/peaks-text";

const S = STUDIO_COPY.shortlist;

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

/** ★WHETHER A PRESS MAY GO, asked in one place by the button, every "Try again" and the press itself: nothing is bought without the whole price on show. */
export function mayPress(p: { count: number; state: QuoteBlockState; noPlan: boolean; pending: boolean; wordsMissing: boolean }): boolean {
  return p.count > 0 && p.count <= MAX_FINALS_PER_PRESS && p.state === "quote" && !p.noPlan && !p.pending && !p.wordsMissing;
}

/** Some started: the Peaks ran short, or the api's own reason for the rest, said after how many did start. */
const partLine = (started: number, why: string | undefined): string => (why === undefined ? S.shortSome(started) : `${S.started(started)} ${S.restNotStarted} ${why}`);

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
  /** The looks that already have their final: said on the row, and not to be ticked. */
  made?: (previewId: string) => boolean;
  /** ...and the receipt for that price is not in hand. */
  wordsMissing?: boolean;
  /** Why nothing was bought: a ticked designed ad with a change that was not saved, or one that is not as it was shown. `item`: the one to open. */
  stopped?: Stopped;
  /** "Edit this one" was pressed. */
  onEdit?: () => void;
  makeInstead?: { label: string; onPress: () => void };
  /** Some were started and the rest were not: how many, and why when it was not the Peaks. */
  startedShort?: number;
  startedWhy?: string;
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
                <Checkbox id={`studio-final-${it.previewId}`} checked={p.selected.has(it.previewId)} disabled={p.pending || p.onItsWay?.(it.previewId) || p.made?.(it.previewId)} onCheckedChange={() => p.onToggle(it.previewId)} />
                {/* ★An ad that is not ticked, or cannot be just now, is never faded (owner). */}
                <Label htmlFor={`studio-final-${it.previewId}`} className="flex min-w-0 flex-1 items-center gap-3 py-1 peer-disabled:opacity-100">
                  <span className="size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                    {it.thumbUrl && <MediaImage src={it.thumbUrl} alt="" width={56} height={56} className="size-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{it.headline || S.untitled}</span>
                    {it.productTitle && <span className="block truncate text-xs text-muted-foreground">{it.productTitle}</span>}
                    {p.onItsWay?.(it.previewId) && <span className="block text-xs font-medium">{S.chip.making}</span>}
                    {p.made?.(it.previewId) && <span className="block text-xs font-medium">{S.chip.made}</span>}
                  </span>
                </Label>
              </li>
            ))}
          </ul>
          {n === 0 && !p.pending && items.some((i) => !p.onItsWay?.(i.previewId) && !p.made?.(i.previewId)) && <p className="text-sm text-muted-foreground">{S.selectNone}</p>}
          {nothing && !p.stopped && !p.refusal && p.startedShort === undefined && <p className="text-sm text-muted-foreground">{S.nothingLeft}</p>}
          {n > MAX_FINALS_PER_PRESS && <p className="text-sm text-muted-foreground">{S.tooMany(MAX_FINALS_PER_PRESS)}</p>}
          {n > 0 && n <= MAX_FINALS_PER_PRESS && (
            <QuoteBlock state={p.quote.state} peaks={p.quote.peaks} units={n} kind="finals" free={p.quote.free} left={p.left} help />
          )}
          {p.resets && <p className="text-sm">{S.resetNote}</p>}
          {p.startedShort !== undefined && <p role="status" className="text-sm">{partLine(p.startedShort, p.startedWhy)}</p>}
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
  const [short, setShort] = useState<{ started: number; why?: string }>();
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
  const held = useOnItsWay(qc, businessId);
  // ★What this sheet was told stays told, whatever the lists say next: the one already being made, and the looks that have their final.
  const [running, setRunning] = useState<readonly string[]>([]);
  const [had, setHad] = useState<readonly string[]>([]);
  const onItsWay = (id: string) => held(id) || running.includes(id);
  const made = (id: string) => had.includes(id) || !!items.find((i) => i.previewId === id)?.finalEnded;
  const waiting = items.filter((i) => !onItsWay(i.previewId) && !made(i.previewId));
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

  /** A designed ad is checked before it is bought. ★Loaded when pressed, not with the page: the bar is on every Studio screen. */
  const check = async (): Promise<Stopped | undefined> =>
    chosen.some((i) => i.ad) ? (await import("@/lib/studio-final-check")).checkBeforeBuying(qc, chosen) : undefined;

  /** One of the ads pressed is being made already. Of several, it is named: the api starts none of the others. */
  const runningLine = (id: string | undefined): string => {
    const it = chosen.length > 1 ? chosen.find((i) => i.previewId === id) : undefined;
    return it ? S.alreadyOne(it.headline || S.untitled) : STUDIO_COPY.refusal.alreadyRunning;
  };

  const confirm = async () => {
    if (!mayPress({ count: chosen.length, state, noPlan, pending, wordsMissing })) return;
    const mine = ++pressId.current;
    const gone = () => pressId.current !== mine;
    // ★Fixed at the press: "Try again" is for exactly these, less any no longer waiting, never the next in the list.
    const ids = chosen.map((i) => i.previewId);
    setPicked(new Set(ids));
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
    const taken = chosen.find((i) => isOnItsWay(qc, businessId, i.previewId));
    if (!stop && taken) stop = { line: runningLine(taken.previewId) };
    if (stop) {
      if (stop.running) setRunning((r) => [...r, stop.running!]);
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
            const why = r.refused.code === "CREDITS_EXHAUSTED" ? undefined : r.refused.message;
            // With the sheet closed the toast is all there is: it says what was not started too.
            if (gone()) toast(why === undefined ? `${S.started(started)} ${S.shortSome(started)}` : partLine(started, why));
            else {
              setShort({ started, why });
              toast(S.started(started));
            }
            return;
          }
          toast.success(S.started(started));
          if (!gone()) close();
        },
        (e) => {
          // ★No answer is not a refusal: it may have started, so it is never said that nothing was charged.
          const r = gotNoAnswer(e) ? NO_ANSWER : studioRefusal(e, "Making a final");
          // Switched off is true of the whole screen, whichever sheet heard it.
          if (r.tone === "not_released") onNotReleased();
          // ★Already being made is not a failure: it is said as it is, with nothing to try again.
          const already = r.code === "ACT_ALREADY_RUNNING";
          const stop = endedIds(e, ids);
          const ended = chosen.length > 1 ? chosen.find((i) => i.previewId === stop[0]) : undefined;
          const text = already ? runningLine(runningIn(e, ids)) : ended ? `${ended.headline || S.untitled}: ${r.text} ${S.restNotStarted}` : r.text;
          if (gone()) {
            if (already) toast(text);
            else toast.error(text);
          } else if (r.tone === "not_released") setOff(true);
          else if (already) setStopped({ line: text });
          else setRefusal(ended ? { ...r, text } : r);
          // ★Those alone are unticked (the lists are read again with every answer), so the next press can go.
          if (!gone() && stop.length > 0) {
            setPicked(new Set(ids.filter((id) => !stop.includes(id))));
            if (r.code === "FINAL_EXISTS") setHad((h) => [...h, ...stop]);
          }
          const taking = runningIn(e, ids);
          if (!gone() && taking) setRunning((x) => [...x, taking]);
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
          made={made}
          quote={{ state, peaks: quote.quote?.peaks, free: quote.quote?.free }}
          left={left}
          pending={pending}
          stopped={stopped}
          onEdit={close}
          // After no answer, once none of those pressed is listed any more there is nothing to try again.
          refusal={refusal === NO_ANSWER && !items.some((i) => picked?.has(i.previewId)) ? undefined : refusal}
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
          startedShort={short?.started}
          startedWhy={short?.why}
          onConfirm={confirm}
          onCancel={close}
          onClearRefusal={() => setRefusal(undefined)}
        />
        <SheetFooter className="p-0 pb-[env(safe-area-inset-bottom)]" />
      </SheetContent>
    </Sheet>
  );
}
