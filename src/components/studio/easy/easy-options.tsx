"use client";

import { STUDIO_COPY } from "@/lib/studio-copy";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PeaksText } from "@/components/peaks/peaks-text";
import { RefusalNote } from "@/components/studio/refusal-note";
import { NO_PLAN_ACTION, NO_PLAN_COPY, NO_PLAN_HREF } from "@/lib/no-plan";
import { FirstLight, type LightOptions } from "@/components/studio/easy/first-light";
import { CARD, Picture } from "@/components/studio/easy/easy-start";
import type { PreviewView } from "@/lib/api/creative-studio";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";
import type { LightBox } from "@/lib/studio-first-light";
import { STUDIO_PATHS, type StudioRefusal } from "@/lib/studio-flow";
import { shownPeaks, shownPeaksUp } from "@/lib/studio-peaks";

export function WorkingCard({ title, line, note, boxes, onShown, onBack, light }: { title: string; line: string; note: string; boxes?: LightBox[]; onShown?: () => void; onBack?: () => void; /** Designed ads: their captions and shape, and the drawn order (the note, then Back). */ light?: LightOptions }) {
  return (
    <section className={CARD} aria-labelledby="studio-easy-working" data-slot="studio-easy-working">
      <h2 id="studio-easy-working" className="font-display text-xl font-semibold">
        {title}
      </h2>
      {boxes && <FirstLight boxes={boxes} onShown={onShown} {...light} />}
      <p role="status" className="text-sm">
        {line}
      </p>
      {light && <p className="text-sm text-muted-foreground">{note}</p>}
      {onBack && (
        <Button type="button" variant="ghost" className="h-11" onClick={onBack}>
          {C.back}
        </Button>
      )}
      {!light && <p className="text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

export type ActPrice = { state: "loading" } | { state: "failed"; retry: () => void } | { state: "ready"; peaks: number; free?: boolean } | { state: "short" } | { state: "off" } | { state: "noplan" };

export interface PickCardProps {
  options: PreviewView[];
  /** The one shown already has its final. */
  made?: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
  /** The rule's choice, or null when the business has too little history: then nothing is claimed. */
  pickId: string | null;
  why?: string;
  channel?: string;
  canMake: boolean;
  use: ActPrice;
  more: ActPrice;
  cameThrough?: string;
  note?: string;
  pending: boolean;
  refusal?: StudioRefusal;
  onUse: () => void;
  onMore: () => void;
  /** "Try again" after a refusal: the press that failed, and no other. */
  onRetry: () => void;
  onRequote: () => void;
  /** Free ways out. */
  onBack: () => void;
  /** A story or reel: the options keep the picture's own shape, so its words are never cropped away. */
  story?: boolean;
  /** Absent while there is only one suggestion. */
  onAnother?: () => void;
}

/** The options: the big picture, the choice, and the two priced acts. */
export function PickCard(p: PickCardProps) {
  const at = Math.max(0, p.options.findIndex((o) => o.id === p.selectedId));
  const selected = p.options[at]!;
  const alt = (o: PreviewView, i: number) => [C.option(i + 1), o.headline, o.productTitle].filter(Boolean).join(": ");
  return (
    <section className={CARD} aria-labelledby="studio-easy-pick" data-slot="studio-easy-pick">
      <h2 id="studio-easy-pick" className="font-display text-xl font-semibold">
        {p.pickId ? C.pickOurs : C.pickYours}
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
      <div className="grid items-start gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
        <Picture src={selected.imageUrl ?? selected.thumbUrl} alt={alt(selected, at)} className="min-h-60" />
        <div className="space-y-3">
          {p.pickId && <p className="text-sm">{selected.id === p.pickId ? p.why : C.yourChoice}</p>}
          <div role="group" aria-label={C.group} className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {p.options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={o.id === selected.id}
                onClick={() => p.onSelect(o.id)}
                className="rounded-xl border-2 border-transparent text-start aria-pressed:border-foreground"
              >
                <Picture src={o.thumbUrl ?? o.imageUrl} alt={alt(o, i)} className={p.story ? "aspect-[9/16]" : "aspect-[4/5]"} />
                <span className="block px-1.5 py-1 text-xs">{o.id === p.pickId ? C.ourPick : C.option(i + 1)}</span>
              </button>
            ))}
          </div>
          {p.made && <p className="text-sm font-medium">{STUDIO_COPY.shortlist.chip.made}</p>}
          {p.canMake ? (
            <div className="flex flex-wrap items-center gap-2">
              {p.use.state === "noplan" ? (
                <Button asChild className="h-11">
                  <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
                </Button>
              ) : p.use.state === "short" ? (
                <Button asChild className="h-11">
                  <Link href={STUDIO_PATHS.buyPeaks}>{C.addPeaks}</Link>
                </Button>
              ) : p.use.state === "failed" ? (
                <Button type="button" variant="outline" className="h-11" onClick={p.use.retry}>
                  {C.tryAgain}
                </Button>
              ) : p.use.state === "off" ? null : (
                <Button type="button" className="h-11" disabled={p.pending || p.use.state !== "ready"} aria-busy={p.pending || p.use.state === "loading"} onClick={p.onUse}>
                  {p.use.state !== "ready" ? C.pricing : p.use.free ? C.takeThisFree : <PeaksText>{C.takeThis(shownPeaks(p.use.peaks))}</PeaksText>}
                </Button>
              )}
              <MoreButton more={p.more} pending={p.pending} onMore={p.onMore} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{C.askEditorNote}</p>
          )}
          {p.canMake && p.use.state === "noplan" && <p className="text-sm text-muted-foreground">{NO_PLAN_COPY}</p>}
          {p.refusal && <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} />}
          {p.canMake && <p className="text-sm text-muted-foreground">{C.takeNote(p.channel)}</p>}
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

function MoreButton({ more, pending, onMore }: { more: ActPrice; pending: boolean; onMore: () => void }) {
  if (more.state === "ready")
    return (
      <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={onMore}>
        <PeaksText>{C.more(shownPeaksUp(more.peaks))}</PeaksText>
      </Button>
    );
  if (more.state === "failed")
    return (
      <Button type="button" variant="outline" className="h-11" onClick={more.retry}>
        {C.tryAgain}
      </Button>
    );
  return null;
}

/** Every option was set aside: two more at their price, or a new plan. */
export function AsideCard(p: { more: ActPrice; noPlan: boolean; canMake: boolean; pending: boolean; refusal?: StudioRefusal; onMore: () => void; onRetry: () => void; onRequote: () => void; onNewPlan: () => void }) {
  return (
    <section className={CARD} aria-labelledby="studio-easy-aside" data-slot="studio-easy-aside">
      <h2 id="studio-easy-aside" className="font-display text-xl font-semibold">
        {C.asideTitle}
      </h2>
      <p className="text-sm">{C.asideText}</p>
      <div className="flex flex-wrap items-center gap-2">
        {p.canMake && p.noPlan && (
          <Button asChild className="h-11">
            <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
          </Button>
        )}
        {p.canMake && !p.noPlan && <MoreButton more={p.more} pending={p.pending} onMore={p.onMore} />}
        <Button type="button" variant="ghost" className="h-11" onClick={p.onNewPlan}>
          {C.newPlan}
        </Button>
      </div>
      {!p.canMake && <p className="text-sm text-muted-foreground">{C.askEditorNote}</p>}
      {p.refusal && <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} />}
    </section>
  );
}

export function DriveLink() {
  return (
    <Link href="/dashboard/drive?filter=studio" className="underline underline-offset-2">
      {C.savedLink}
    </Link>
  );
}
