"use client";

import { STUDIO_COPY } from "@/lib/studio-copy";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PeaksText } from "@/components/peaks/peaks-text";
import { RefusalNote } from "@/components/studio/refusal-note";
import { CARD, Picture } from "@/components/studio/easy/easy-start";
import { focusHead } from "@/components/studio/easy/ads-steps";
import type { ActPrice } from "@/components/studio/easy/easy-options";
import type { PreviewView } from "@/lib/api/creative-studio";
import { NO_PLAN_ACTION, NO_PLAN_COPY, NO_PLAN_HREF } from "@/lib/no-plan";
import { ADS_COPY as A, EASY_COPY as C } from "@/lib/studio-easy-copy";
import { adThingOf } from "@/lib/studio-ads";
import { STUDIO_PATHS, type StudioRefusal } from "@/lib/studio-flow";
import { shownPeaks, shownPeaksUp } from "@/lib/studio-peaks";

export interface AdsPickProps {
  options: PreviewView[];
  /** The one shown large. */
  currentId: string;
  ticked: ReadonlySet<string>;
  /** The ads whose look already has its final: said under each, and not in the price. */
  made?: ReadonlySet<string>;
  onShow: (id: string) => void;
  onTick: (id: string, on: boolean) => void;
  pickId: string | null;
  why?: string;
  /** The product as a sentence names it, or "". */
  thing: string;
  productPhoto?: string;
  /** The store photo of each product of the set, by its name: Compare shows the photo of the product the ad on show is of. */
  photoByProduct?: Record<string, string>;
  canMake: boolean;
  /** The price of using what is ticked (or the one shown). */
  use: ActPrice;
  /** An ad among them has its words set again first. */
  reset: boolean;
  more: ActPrice;
  cameThrough?: string;
  note?: string;
  pending: boolean;
  /** The exact price of using them has not arrived: only that button waits. */
  useWaiting?: boolean;
  refusal?: StudioRefusal;
  /** Free: on to the Edit step with what is ticked (or the one shown). */
  onContinue: () => void;
  /** Straight to full quality. */
  onSkip: () => void;
  /** Reached by a step: the heading takes the focus. */
  focus?: boolean;
  onMore: () => void;
  onRetry: () => void;
  onRequote: () => void;
  onBack: () => void;
  onAnother?: () => void;
}

/** Every line of a set in one grid cell, only the current one seen: the box keeps the height of the longest, so switching moves nothing. */
function Hold({ lines, at, className = "" }: { lines: React.ReactNode[]; at: number; className?: string }) {
  return (
    <div className={`grid ${className}`}>
      {lines.map((l, i) => (
        <div key={i} className={`col-start-1 row-start-1 ${i === at ? "" : "invisible"}`} aria-hidden={i === at ? undefined : true}>
          {l}
        </div>
      ))}
    </div>
  );
}

const MAIN = "h-11 w-full justify-center md:w-64";
const SECOND = "h-11 w-full justify-center md:w-60";

export function AdsPick(p: AdsPickProps) {
  const [compare, setCompare] = useState(false);
  const at = Math.max(0, p.options.findIndex((o) => o.id === p.currentId));
  const headline = (o: PreviewView) => o.ad?.headline ?? o.headline ?? "";
  const anySmall = p.options.some((o) => o.ad?.check?.smallText);
  const current = p.options[at]!;
  const currentThing = adThingOf(current.ad, p.thing);
  // One product on the ad and its photo known: that photo. Otherwise the set's first, as before.
  const comparePhoto = (current.ad?.products?.length === 1 ? p.photoByProduct?.[current.ad.products[0]!] : undefined) ?? p.productPhoto;
  return (
    <section className={CARD} aria-labelledby="studio-easy-pick" data-slot="studio-ads-pick">
      <h2 id="studio-easy-pick" ref={p.focus ? focusHead : undefined} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
        {A.pickTitle}
      </h2>
      {p.cameThrough && (
        <p role="status" className="text-sm">
          {p.cameThrough}
        </p>
      )}
      {p.note && (
        <p role="status" className="text-sm">
          {p.note}
        </p>
      )}
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        {/* Every large picture is here from the start, so switching never waits or jumps. */}
        <div className="grid" data-slot="studio-ads-big">
          {p.options.map((o, i) => (
            <div key={o.id} className={`col-start-1 row-start-1 ${i === at ? "" : "invisible"}`}>
              <Picture src={o.imageUrl ?? o.thumbUrl} alt={i === at ? headline(o) : ""} className="aspect-[4/5]" />
            </div>
          ))}
        </div>
        <div className="min-w-0 space-y-3">
          <Hold
            className="text-sm"
            at={at}
            lines={p.options.map((o) => (
              <p key={o.id}>
                <b>{o.ad?.name ?? headline(o)}</b>
                {o.id === p.pickId && (
                  <>
                    {" "}
                    {A.wouldUse} {p.why}
                  </>
                )}
              </p>
            ))}
          />
          <div role="group" aria-label={A.pickGroup(p.options.length)} className="grid grid-cols-2 gap-2.5 pt-1 md:grid-cols-4">
            {p.options.map((o, i) => {
              const on = p.ticked.has(o.id);
              const name = o.id === p.pickId ? A.ourPick : A.ad(i + 1);
              return (
                <div key={o.id} data-ticked={on || undefined}>
                  {/* ★An ad that is not ticked is never faded, greyed or dimmed (owner, 2026-12-30): a tick only ADDS a shadow, a border and a lift. */}
                  <button
                    type="button"
                    aria-pressed={i === at}
                    onClick={() => p.onShow(o.id)}
                    className={`block w-full rounded-xl border-2 p-0 text-start transition-[box-shadow,translate] duration-150 motion-reduce:transition-none ${
                      on ? "-translate-y-[3px] border-foreground shadow-[0_0_0_2px_var(--foreground),0_12px_24px_-4px_rgb(0_0_0/0.5)]" : i === at ? "border-muted-foreground" : "border-transparent"
                    }`}
                  >
                    <Picture src={o.thumbUrl ?? o.imageUrl} alt={A.see(headline(o))} className="aspect-[4/5]" />
                  </button>
                  {p.canMake ? (
                    <label className={`flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] ${on ? "font-bold" : ""}`}>
                      <input type="checkbox" className="m-0 size-5 flex-none accent-foreground" checked={on} disabled={p.pending} onChange={(e) => p.onTick(o.id, e.target.checked)} />
                      {/* Bold must not change the width of the line: the bold width is always kept. */}
                      <span data-label={name} className="grid after:invisible after:col-start-1 after:row-start-1 after:h-0 after:font-bold after:content-[attr(data-label)]">
                        <span className="col-start-1 row-start-1">{name}</span>
                      </span>
                    </label>
                  ) : (
                    <span className="flex min-h-11 items-center text-[13px]">{name}</span>
                  )}
                  {p.made?.has(o.id) && <p className="text-xs text-muted-foreground">{STUDIO_COPY.shortlist.chip.made}</p>}
                </div>
              );
            })}
          </div>
          {p.canMake ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" className={MAIN} data-slot="studio-ads-continue" disabled={p.pending} onClick={p.onContinue}>
                  {A.continueWith(p.ticked.size)}
                </Button>
                {p.use.state === "noplan" ? (
                  <Button asChild variant="outline" className={SECOND}>
                    <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
                  </Button>
                ) : p.use.state === "short" ? (
                  <Button asChild variant="outline" className={SECOND}>
                    <Link href={STUDIO_PATHS.buyPeaks}>{C.addPeaks}</Link>
                  </Button>
                ) : p.use.state === "failed" ? (
                  <Button type="button" variant="outline" className={SECOND} onClick={p.use.retry}>
                    {C.tryAgain}
                  </Button>
                ) : p.use.state === "off" ? null : (
                  <Button type="button" variant="outline" className={SECOND} data-slot="studio-ads-use" disabled={p.pending || p.useWaiting || p.use.state !== "ready"} aria-busy={p.pending || p.useWaiting || p.use.state === "loading"} onClick={p.onSkip}>
                    {p.use.state !== "ready" ? C.pricing : <PeaksText>{A.skip(p.use.free ? null : shownPeaks(p.use.peaks))}</PeaksText>}
                  </Button>
                )}
                {p.more.state === "ready" ? (
                  <Button type="button" variant="outline" className="h-11" disabled={p.pending} onClick={p.onMore}>
                    <PeaksText>{A.more(shownPeaksUp(p.more.peaks))}</PeaksText>
                  </Button>
                ) : p.more.state === "failed" ? (
                  <Button type="button" variant="outline" className="h-11" onClick={p.more.retry}>
                    {C.tryAgain}
                  </Button>
                ) : null}
              </div>
              {/* The line's room is held whenever any ad needs it, so ticking that ad moves nothing. */}
              {p.options.some((o) => o.ad?.needsReset) && <p className={`text-sm ${p.reset ? "" : "invisible"}`}>{A.resetNote}</p>}
              {p.use.state === "noplan" && <p className="text-sm text-muted-foreground">{NO_PLAN_COPY}</p>}
              {p.refusal && <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} />}
              <p className="text-sm text-muted-foreground">{A.several}</p>
            </>
          ) : (
            <p className="text-sm font-semibold">{A.askEditor}</p>
          )}
          <div className="space-y-2.5 border-t pt-3 text-sm">
            <Hold
              at={at}
              lines={p.options.map((o) => (
                <p key={o.id}>
                  {o.ad?.check?.words ? A.wordsMatch : ""} {o.ad?.check?.product ? A.productMatches(adThingOf(o.ad, p.thing)) : ""}
                </p>
              ))}
            />
            {anySmall && <p className={current.ad?.check?.smallText ? "" : "invisible"}>{A.smallHard}</p>}
            {comparePhoto && (
              <>
                <Button type="button" variant="outline" className="h-11" aria-expanded={compare} onClick={() => setCompare((v) => !v)}>
                  {A.compare}
                </Button>
                {compare && (
                  <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3">
                    <Picture src={comparePhoto} alt={A.compareAlt(currentThing)} />
                    <p className="text-muted-foreground">{A.compareText}</p>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" className="h-11" onClick={p.onBack}>
              {C.back}
            </Button>
            {p.onAnother && (
              <Button type="button" variant="ghost" className="h-11" onClick={p.onAnother}>
                {C.another}
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
