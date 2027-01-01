"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PeaksText } from "@/components/peaks/peaks-text";
import { RefusalNote } from "@/components/studio/refusal-note";
import { CARD, Picture } from "@/components/studio/easy/easy-start";
import { focusHead } from "@/components/studio/easy/ads-steps";
import type { ActPrice } from "@/components/studio/easy/easy-options";
import { NUDGE_WAIT_MS, useAdEditor, type EditState, type WordPart } from "@/hooks/use-ad-edits";
import { usePressQuote } from "@/hooks/use-studio-flow";
import { studioApi, type AdPart, type PreviewView, type Swatch } from "@/lib/api/creative-studio";
import { NO_PLAN_ACTION, NO_PLAN_COPY, NO_PLAN_HREF } from "@/lib/no-plan";
import { formatPeaks } from "@/lib/pricing";
import { ADS_COPY as A, EASY_COPY as C } from "@/lib/studio-easy-copy";
import { adThingOf } from "@/lib/studio-ads";
import { wordsStuck } from "@/lib/studio-stuck";
import { receiptsOf, STUDIO_PATHS, type StudioRefusal } from "@/lib/studio-flow";
import { shownPeaks } from "@/lib/studio-peaks";

/** One arrow press moves a part this far (8 px of the 1024 x 1280 picture). */
const STEP_X = 8 / 1024;
const STEP_Y = 8 / 1280;
/** The longest line the boxes take. */
const LINE_MAX = 70;
const BUTTON_MAX = 48;
/** A letter outside the Latin script: what the api sets again in a real font. */
const OTHER_SCRIPT = /[^\P{L}\p{Script=Latin}\p{Script=Common}]/u;
const SAID = { headline: "headline", offer: "small line", cta: "button words" } as const;

type Lift = "words" | "product";
/** The primary button keeps one width whatever its label says, so nothing beside it moves. */
const GO = "h-11 w-full md:w-[290px]";

export interface AdsEditProps {
  creativeId: string;
  preview: PreviewView;
  palette: Swatch[];
  thing: string;
  /** How many ads the pick screen has, for the way back. */
  ads: number;
  canMake: boolean;
  noPlan: boolean;
  left: number | null;
  /** The price of making every ad of the round in full quality. */
  use: ActPrice;
  title: string;
  /** The row of picked ads; empty for one ad. */
  strip: StripItem[];
  onGo: (id: string) => void;
  /** Others are not ready yet: this one is marked ready and the next is shown, free. */
  nextAd: boolean;
  onNext: () => void;
  /** Takes this ad out of the round; absent when it is the only one. */
  onLeave?: () => void;
  /** How many the one press makes. */
  count: number;
  /** An ad of the round has its words set in a real font as it is made. */
  anyReset: boolean;
  /** Why the one press waits, or why it was not taken. */
  waiting?: string;
  blocked?: string;
  focus?: boolean;
  /** The price of using this one as it is, as a number, also while the balance does not cover it. */
  usePeaks?: number;
  /** The words or the product being lifted now. */
  lifting: Lift | null;
  liftFailed: Lift | null;
  pending: boolean;
  /** The press that buys is on its way: nothing about the ads can be changed until it is answered. */
  buying?: boolean;
  /** The exact price of using it has not arrived: only that button waits. */
  useWaiting?: boolean;
  refusal?: StudioRefusal;
  onLift: (part: Lift, receipts: { main?: string }) => void;
  /** Called once everything typed is saved. */
  onUse: () => void;
  onBack: () => void;
  onRetry: () => void;
  onRequote: () => void;
}

export interface StripItem {
  id: string;
  name: string;
  thumb: string | null;
  status: string;
  current: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Item extends Box {
  part: AdPart;
  src: string | undefined;
  name: string;
  alt: string;
}

export function AdsEdit(p: AdsEditProps) {
  const { preview } = p;
  const thing = adThingOf(preview.ad, p.thing);
  const ad = preview.ad!;
  const { editor, state } = useAdEditor(p.creativeId, preview.id);
  const version = preview.layoutVersion;
  const opened = ad.opened.words || ad.opened.product;

  const layers = useQuery({
    queryKey: ["studio-ad-layers", p.creativeId, preview.id, version, ad.opened.words, ad.opened.product],
    queryFn: () => studioApi.layers(p.creativeId, preview.id),
    enabled: p.canMake && opened && !p.lifting,
    retry: false,
    // signed addresses: asked again only when the look changes, or a picture cannot be loaded
    staleTime: 4 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
  const data = opened ? layers.data : undefined;

  // ★The api signs a new address on every read: the first one of each look is kept, so the picture is not downloaded again under the merchant.
  const [held, setHeld] = useState({ version, src: preview.imageUrl ?? preview.thumbUrl });
  if (held.version !== version || (!held.src && preview.imageUrl)) setHeld({ version, src: preview.imageUrl ?? preview.thumbUrl });
  const [shown, setShown] = useState(0);

  const [drag, setDrag] = useState<(Box & { part: AdPart }) | null>(null);
  // A background that will not load is asked for once more (its address may have run out), then said, never asked for over and over.
  const [plate, setPlate] = useState({ version: -1, failures: 0 });
  const broken = !!data && plate.version === data.layoutVersion && plate.failures > 1;
  const plateFailed = () => {
    if (!data) return;
    const failures = plate.version === data.layoutVersion ? plate.failures : 0;
    if (failures > 1) return;
    setPlate({ version: data.layoutVersion, failures: failures + 1 });
    if (failures === 0) void layers.refetch();
  };
  /** Parts put somewhere the api's picture does not show yet: then the page draws the layers itself. */
  const composing = !!data?.plateUrl && !broken && (!!drag || Object.values(state.moves).some((m) => m.version === undefined || m.version > shown));
  useEffect(() => {
    if (data) editor.settle(Math.min(shown, data.layoutVersion));
  }, [editor, data, shown, state.moves]);

  const place = (part: AdPart, box: Box): Box => {
    if (drag?.part === part) return drag;
    const m = state.moves[part];
    if (!m || (m.version !== undefined && data && data.layoutVersion >= m.version)) return box;
    let out = box;
    if (m.scale !== undefined && data?.product) {
      const k = m.scale / data.product.scale;
      out = { x: box.x + (box.w * (1 - k)) / 2, y: box.y + (box.h * (1 - k)) / 2, w: box.w * k, h: box.h * k };
    }
    return { ...out, x: m.x ?? out.x, y: m.y ?? out.y };
  };

  const items: Item[] = [];
  if (data?.product?.url && ad.opened.product) items.push({ part: "product", src: data.product.url, name: A.thingHead(thing), alt: thing || "product", ...place("product", data.product) });
  if (data && ad.opened.words) {
    for (const w of data.words) {
      const words = w.part === "headline" ? ad.headline : w.part === "offer" ? ad.small : ad.cta;
      const src = w.dataUrl ?? w.url;
      if (!src) continue;
      items.push({ part: w.part, src, name: w.part === "headline" ? A.headline : w.part === "offer" ? A.smallLine : A.buttonWords, alt: words ?? "", ...place(w.part, w) });
    }
  }

  const canvas = useRef<HTMLDivElement>(null);
  const start = (item: Item, e: React.PointerEvent<HTMLDivElement>) => {
    const rect = canvas.current?.getBoundingClientRect();
    if (!rect?.width || frozen) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.focus({ preventScroll: true });
    el.setPointerCapture?.(e.pointerId);
    const from = { X: e.clientX, Y: e.clientY };
    let at: (Box & { part: AdPart }) | null = null;
    const move = (m: PointerEvent) => {
      at = {
        part: item.part,
        w: item.w,
        h: item.h,
        x: clamp(item.x + (m.clientX - from.X) / rect.width, item.w),
        y: clamp(item.y + (m.clientY - from.Y) / rect.height, item.h),
      };
      setDrag(at);
    };
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      if (at) editor.move(item.part, at.x, at.y);
      setDrag(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };
  const key = (item: Item, e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-STEP_X, 0], ArrowRight: [STEP_X, 0], ArrowUp: [0, -STEP_Y], ArrowDown: [0, STEP_Y] }[e.key];
    if (!step) return;
    e.preventDefault();
    if (frozen) return;
    editor.move(item.part, clamp(item.x + step[0]!, item.w), clamp(item.y + step[1]!, item.h), NUDGE_WAIT_MS);
  };

  const wordsQuote = usePressQuote(p.creativeId, "open_words", undefined, p.canMake && !p.noPlan && ad.canOpen.words && !ad.opened.words && !p.lifting, undefined, preview.id);
  const thingQuote = usePressQuote(p.creativeId, "open_product", undefined, p.canMake && !p.noPlan && ad.canOpen.product && !ad.opened.product && !p.lifting, undefined, preview.id);

  const [using, setUsing] = useState(false);
  // ★While the edits are being saved for the press, and while it is on its way, what is being bought does not change.
  const held_ = using || !!p.buying;
  const frozen = !!p.lifting || held_;

  const lock = (part: Lift) => {
    const words = part === "words";
    const q = words ? wordsQuote : thingQuote;
    const title = words ? A.words : A.thingHead(thing);
    const cost = q.quote?.totalPeaks;
    const short = cost !== undefined && p.left !== null && cost > p.left;
    // "once you have N": only while the balance does not cover using it as it is.
    const asIs = p.usePeaks !== undefined && p.left !== null && p.usePeaks > p.left ? shownPeaks(p.usePeaks) : null;
    return (
      <>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {p.lifting === part ? (
          <p role="status" className="text-sm">
            {words ? A.liftingWords : A.liftingThing(thing)} {A.liftNote}
          </p>
        ) : (
          <>
            {p.liftFailed === part && (
              <p role="alert" className="text-sm text-destructive">
                {words ? A.liftFailedWords : A.liftFailedThing(thing)}
              </p>
            )}
            <p className="text-sm text-muted-foreground">{words ? A.payOnceWords : A.payOnceThing}</p>
            {p.noPlan ? (
              <>
                <Button asChild className="h-11">
                  <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
                </Button>
                <p className="text-sm text-muted-foreground">{NO_PLAN_COPY}</p>
              </>
            ) : short && cost !== undefined && p.left !== null ? (
              <>
                <p role="status" className="text-sm">
                  <PeaksText>{(words ? A.shortWords : (c: string, h: string, u: string | null) => A.shortThing(thing, c, h, u))(shownPeaks(cost), formatPeaks(p.left), asIs)}</PeaksText>
                </p>
                <Button asChild className="h-11">
                  <Link href={STUDIO_PATHS.buyPeaks}>{C.addPeaks}</Link>
                </Button>
              </>
            ) : q.unavailable ? (
              <Button type="button" variant="outline" className="h-11" onClick={() => void q.refetch()}>
                {C.tryAgain}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-start"
                disabled={p.pending || frozen || !q.quote}
                aria-busy={!q.quote}
                onClick={() => q.quote && p.onLift(part, receiptsOf(q.quote))}
              >
                {!q.quote ? (
                  C.pricing
                ) : (
                  <span>
                    {p.liftFailed === part ? C.tryAgain : words ? A.changeWords : A.moveThing(thing)} · <PeaksText>{A.price(shownPeaks(q.quote.totalPeaks))}</PeaksText>
                  </span>
                )}
              </Button>
            )}
          </>
        )}
      </>
    );
  };

  const value = (part: WordPart) => state.typed[part] ?? (part === "headline" ? ad.headline : part === "offer" ? ad.small : ad.cta) ?? "";
  const lines: WordPart[] = ["headline", ...(ad.designedSmall || ad.small ? (["offer"] as const) : []), ...(ad.designedCta || ad.cta ? (["cta"] as const) : [])];
  // ★Words that did not fit: said at the field to shorten. The line still drawn as lettering (a picture, not a drawing of ours) is the one; else every line in that script.
  const stuck = wordsStuck(ad);
  const foreign = stuck ? lines.filter((part) => OTHER_SCRIPT.test((part === "headline" ? ad.headline : part === "offer" ? ad.small : ad.cta) ?? "")) : [];
  const drawnStill = foreign.filter((part) => data?.words.some((w) => w.part === part && w.url));
  const toShorten = drawnStill.length > 0 ? drawnStill : foreign;
  const first = toShorten[0] ?? (stuck ? "headline" : undefined);
  const toFix = useRef<HTMLInputElement>(null);
  const blocked = p.blocked;
  const buying = p.buying;
  useEffect(() => {
    if (blocked && stuck && !buying) toFix.current?.focus();
  }, [blocked, stuck, buying]);
  const product = data?.product;
  const size = Math.round((state.moves.product?.scale ?? product?.scale ?? 1) * 100);
  const offerAsked = state.notice?.kind === "offer";
  const check = checkLine(state, ad, lines.includes("offer") ? value("offer") : null, value("headline"), lines.includes("cta") ? value("cta") : null);
  const changed = preview.canUndo || Object.keys(state.typed).length > 0;
  const boxId = useId();
  // ★A screen that was left presses nothing when the saving it waited for comes through: the press for full quality is paid.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);
  const use = async () => {
    setUsing(true);
    try {
      if ((await editor.flush()) && !gone.current) (p.nextAd ? p.onNext : p.onUse)();
    } finally {
      setUsing(false);
    }
  };

  const hint = ad.opened.words && ad.opened.product ? A.hintBoth(thing) : ad.opened.words ? A.hintWords : ad.opened.product ? A.hintThing(thing) : A.hintNone;

  return (
    <section className={CARD} aria-labelledby="studio-easy-edit" data-slot="studio-ads-edit">
      <h2 id="studio-easy-edit" ref={p.focus ? focusHead : undefined} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
        {p.title}
      </h2>
      {p.strip.length > 0 && (
        <div role="group" aria-label={A.stripLabel} className="flex flex-wrap gap-1.5 md:gap-2.5">
          {p.strip.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={held_}
              aria-current={s.current ? "true" : undefined}
              onClick={() => p.onGo(s.id)}
              className="grid min-w-0 flex-[1_1_44%] grid-cols-[52px_minmax(0,1fr)] items-center gap-2.5 rounded-[10px] border bg-card py-1.5 pe-3.5 ps-1.5 text-start text-[13px] aria-[current]:border-foreground aria-[current]:shadow-[0_0_0_1px_var(--foreground)] md:w-52 md:flex-none"
            >
              <Picture src={s.thumb} alt="" className="aspect-[4/5]" />
              <span>
                <b className="block">{s.name}</b>
                <span className="text-muted-foreground">{s.status}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div>
          <div ref={canvas} className="relative aspect-[4/5] select-none overflow-hidden rounded-[10px] bg-muted" data-slot="studio-ads-canvas" data-composing={composing || undefined}>
            {held.src && (
              // eslint-disable-next-line @next/next/no-img-element -- merchant media stays off the optimiser (see MediaImage)
              <img src={held.src} alt={ad.headline ?? ""} className="absolute inset-0 size-full object-cover" onLoad={() => setShown(held.version)} onError={() => setShown(held.version)} />
            )}
            {data && (
              // eslint-disable-next-line @next/next/no-img-element -- as above; loaded before the first drag, seen only while one is on
              <img key={layers.dataUpdatedAt} src={data.plateUrl ?? undefined} alt="" className={`pointer-events-none absolute inset-0 size-full object-cover ${composing ? "" : "opacity-0"}`} onError={plateFailed} />
            )}
            {items.map((it) => (
              <div
                key={it.part}
                role="group"
                tabIndex={0}
                aria-label={A.dragName(it.name)}
                data-part={it.part}
                className="absolute cursor-grab touch-none outline-offset-[3px] hover:outline-2 hover:outline-dashed hover:outline-ring focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-ring"
                style={{ left: pct(it.x), top: pct(it.y), width: pct(it.w), height: pct(it.h) }}
                onPointerDown={(e) => start(it, e)}
                onKeyDown={(e) => key(it, e)}
              >
                {it.src && (
                  // eslint-disable-next-line @next/next/no-img-element -- a layer of the merchant's own ad
                  <img src={it.src} alt={it.alt} draggable={false} className={`pointer-events-none size-full ${it.part === "product" ? "object-contain" : ""} ${composing ? "" : "opacity-0"}`} />
                )}
              </div>
            ))}
            {data?.logo && (
              // eslint-disable-next-line @next/next/no-img-element -- the logo's own layer, so it stays while something is dragged
              <img src={data.logo.url} alt="" className={`pointer-events-none absolute ${composing ? "" : "opacity-0"}`} style={{ left: pct(data.logo.x), top: pct(data.logo.y), width: pct(data.logo.w), height: pct(data.logo.h) }} />
            )}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{hint}</p>
        </div>
        <div className="min-w-0 space-y-3.5">
          {(ad.opened.words || ad.canOpen.words || p.lifting === "words") && (
            <div className="space-y-2.5">
              {!ad.opened.words ? (
                lock("words")
              ) : (
                <>
                  <h3 className="text-[15px] font-semibold">{A.wordsFree}</h3>
                  {lines.map((part) => {
                    const label = part === "headline" ? A.headline : part === "offer" ? A.smallLine : A.buttonWords;
                    const wrong = toShorten.includes(part) || first === part;
                    return (
                      <div key={part} className="space-y-2.5">
                        <label htmlFor={`${boxId}-${part}`} className="block text-[13px] text-muted-foreground">
                          {label}
                        </label>
                        <Input
                          id={`${boxId}-${part}`}
                          ref={first === part ? toFix : undefined}
                          className="h-11 text-base"
                          maxLength={part === "cta" ? BUTTON_MAX : LINE_MAX}
                          value={value(part)}
                          disabled={frozen}
                          aria-invalid={wrong || undefined}
                          aria-describedby={wrong ? `${boxId}-stuck` : undefined}
                          onChange={(e) => editor.type(part, e.target.value)}
                        />
                        {first === part && (
                          <p id={`${boxId}-stuck`} className="text-sm text-destructive">
                            {ad.finalRefused!.message}
                          </p>
                        )}
                        {part === "headline" && preview.wordingOptions.length > 1 && (
                          <div role="group" aria-label={A.others} className="flex flex-wrap gap-2">
                            {preview.wordingOptions.map(({ headline: t }, index) =>
                              t === value("headline") ? null : (
                                <button key={`${index}-${t}`} type="button" disabled={frozen} className="min-h-9 rounded-full border bg-card px-3.5 text-start text-[13px] hover:bg-accent" onClick={() => editor.act({ op: "headline.option", index })}>
                                  {t}
                                </button>
                              ),
                            )}
                          </div>
                        )}
                        <div role="group" aria-label={A.colour(label)} className="flex flex-wrap gap-1">
                          {[{ key: null, name: A.asDesigned, hex: ad.designedColour?.[part] ?? "" }, ...p.palette].map((s) => (
                            <button
                              key={s.key ?? "designed"}
                              type="button"
                              title={s.name}
                              aria-label={s.name}
                              aria-pressed={(ad.colours[part] ?? null) === s.key}
                              // An emptied line has no layer to colour.
                              disabled={frozen || !value(part).trim()}
                              onClick={() => editor.act({ op: "words.colour", part, paletteKey: s.key })}
                              className="flex size-11 items-center justify-center rounded-full border-2 border-transparent aria-pressed:border-foreground disabled:opacity-40"
                            >
                              <span
                                className={`block size-[30px] rounded-full border ${s.hex ? "" : "bg-[linear-gradient(135deg,var(--foreground)_50%,var(--background)_50%)]"}`}
                                style={s.hex ? { background: s.hex } : undefined}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-sm text-muted-foreground">{A.closestFont}</p>
                </>
              )}
            </div>
          )}
          {(ad.opened.product || ad.canOpen.product || p.lifting === "product") && (
            <div className="space-y-2.5 border-t pt-3">
              {!ad.opened.product ? (
                lock("product")
              ) : (
                <>
                  <h3 className="text-[15px] font-semibold">{A.thingFree(thing)}</h3>
                  {product && (
                    <label className="block text-[13px] text-muted-foreground">
                      {A.size}
                      <input
                        type="range"
                        className="block h-8 w-full accent-foreground"
                        disabled={frozen}
                        min={Math.round(Math.max(0.5, product.minScale) * 100)}
                        max={Math.round(Math.min(1.25, product.maxScale) * 100)}
                        value={size}
                        onChange={(e) => editor.scale(Number(e.target.value) / 100)}
                      />
                    </label>
                  )}
                </>
              )}
            </div>
          )}
          {(layers.isError || broken) && opened && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              <span>{A.layersFailed}</span>
              <Button type="button" variant="outline" className="h-11" onClick={() => {
                  setPlate({ version: -1, failures: 0 });
                  void layers.refetch();
                }}
              >
                {C.tryAgain}
              </Button>
            </div>
          )}
          <div className="space-y-2.5 border-t pt-3">
            <div role="status" className="text-sm">
              {check}
              {offerAsked && (
                <>
                  {" "}
                  <Button type="button" variant="outline" size="sm" className="min-h-9" onClick={() => editor.confirmOffer()}>
                    {A.offerYes}
                  </Button>
                </>
              )}
            </div>
            {(p.blocked || (!p.nextAd && p.waiting)) && (
              <p role="alert" className="text-sm">
                {p.blocked || p.waiting}
              </p>
            )}
            {p.refusal && <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} />}
            <div className="flex flex-wrap items-center gap-2">
              <span className={offerAsked ? "invisible w-full md:w-auto" : "w-full md:w-auto"}>
                {p.nextAd ? (
                  <Button type="button" className={GO} disabled={p.pending || using || !!p.lifting} onClick={() => void use()}>
                    {A.nextAd}
                  </Button>
                ) : p.use.state === "noplan" ? (
                  <Button asChild className={GO}>
                    <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
                  </Button>
                ) : p.use.state === "short" ? (
                  <Button asChild className={GO}>
                    <Link href={STUDIO_PATHS.buyPeaks}>{C.addPeaks}</Link>
                  </Button>
                ) : p.use.state === "failed" ? (
                  <Button type="button" variant="outline" className={GO} onClick={p.use.retry}>
                    {C.tryAgain}
                  </Button>
                ) : p.use.state === "off" ? null : (
                  <Button type="button" className={GO} data-slot="studio-ads-make" disabled={p.pending || p.useWaiting || using || !!p.lifting || !!p.waiting || p.use.state !== "ready"} aria-busy={p.pending || p.useWaiting || using} onClick={() => void use()}>
                    {p.use.state !== "ready" ? C.pricing : <PeaksText>{A.makeAll(p.count, p.use.free ? null : shownPeaks(p.use.peaks))}</PeaksText>}
                  </Button>
                )}
              </span>
              {changed && (
                <Button type="button" variant="outline" className="h-11" disabled={frozen} onClick={() => editor.act({ op: "undo" })}>
                  {A.undo}
                </Button>
              )}
              <Button type="button" variant="outline" className="h-11" disabled={frozen || !changed} onClick={() => editor.act({ op: "reset" })}>
                {A.startOver}
              </Button>
              {p.onLeave && (
                <Button type="button" variant="ghost" className="h-11" disabled={p.pending || using} onClick={p.onLeave}>
                  {A.leaveOut}
                </Button>
              )}
              <Button type="button" variant="ghost" className="h-11" disabled={held_} onClick={p.onBack}>
                {A.backToAds(p.ads)}
              </Button>
            </div>
            {p.anyReset && <p className={`text-sm ${p.nextAd ? "invisible" : ""}`}>{A.resetNote}</p>}
            <p className="text-sm text-muted-foreground">
              {p.nextAd ? `${A.noCharge} ` : ""}
              {A.savesItself}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

const pct = (v: number) => `${v * 100}%`;
/** A part stays on the picture. */
const clamp = (v: number, size: number) => Math.min(Math.max(0, v), Math.max(0, 1 - size));

/** The one line under the controls: what is wrong, or that the words are fine (the drawing's order). */
export function checkLine(state: EditState, ad: NonNullable<PreviewView["ad"]>, small: string | null, headline: string, button: string | null = null): string {
  const n = state.notice;
  if (n?.kind === "offer") return A.offer;
  if (n?.kind === "tooLong") return A.tooLong(SAID[n.part]);
  if (n?.kind === "conflict") return A.changedElsewhere;
  if (n?.kind === "failed") return n.message ?? A.saveFailed;
  // Said at the field itself.
  if (wordsStuck(ad)) return "";
  if (ad.opened.words && !headline.trim()) return A.empty("headline");
  if (ad.opened.words && small !== null && !small.trim()) return A.empty("small line");
  if (ad.opened.words && button !== null && !button.trim()) return A.empty("button words");
  if (ad.check?.smallText && ad.small === ad.designedSmall && ad.designedSmall) return A.smallHard;
  return A.fits;
}
