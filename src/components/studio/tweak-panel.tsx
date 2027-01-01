"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { QuoteBlock, useStudioNoPlan, type QuoteBlockState } from "@/components/studio/studio-quote";
import { PreviewImage, ReadabilityHint } from "@/components/studio/preview-card";
import { RefusalNote } from "@/components/studio/refusal-note";
import { SayChange, type SayChangeProps } from "@/components/studio/say-change";
import { useIsMobile } from "@/hooks/use-mobile";
import type { PreviewView, Swatch, TweakOp } from "@/lib/api/creative-studio";
import { shownPeaks } from "@/lib/studio-peaks";
import { WORDING_MAX, wordingOp, type StudioRefusal } from "@/lib/studio-flow";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { partKeys, partOf, shownPart, swatchOf, wordsOverProduct, type PartKey } from "@/lib/studio-parts";
import { cn } from "@/lib/utils";
import { PeaksText } from "@/components/peaks/peaks-text";

const T = STUDIO_COPY.tweak;

/** A quoted press inside the panel (another background, new wording): its own price, confirmed before it runs. */
export interface QuotedTweak {
  /** Is the use case switched on? false = shown disabled with "Coming soon", never a price. */
  available: boolean;
  open: boolean;
  /** What the merchant asked for by typing: the press makes it, so the step says it. */
  asked?: string;
  onOpen: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  /** After "the price changed": drop the sentence; the price is asked again. */
  onClearRefusal: () => void;
  quote: { state: QuoteBlockState; peaks?: number; onRetry: () => void };
  left: number | null;
  pending: boolean;
  refusal?: StudioRefusal;
}

export interface TweakPanelViewProps {
  preview: PreviewView;
  /** The picture's alt text, built from its data (spec 4.7). */
  alt: string;
  palette: Swatch[];
  /** The products of the plan, for "Swap product" (shown only when there is more than one). */
  products: Array<{ id: string; title: string }>;
  canMake: boolean;
  /** A free change is on its way: the picture is dimmed, never blank. */
  pending: boolean;
  error?: StudioRefusal;
  /** The part whose controls are shown, picked on the picture or by name. */
  part: PartKey;
  onPart: (part: PartKey) => void;
  proTools: boolean;
  /** Pro tools: opens the full history (S17), which stands in for the one-step Undo. */
  onHistory?: () => void;
  background: QuotedTweak;
  wording: QuotedTweak;
  onOp: (op: TweakOp) => void;
  /** "Say what to change"; absent until the api has said whether it is on. */
  say?: Omit<SayChangeProps, "background" | "onUndo">;
  announcement?: string;
  /** The page already shows this picture beside the panel: leave the small copy of it out. */
  hidePicture?: boolean;
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{label}</h3>
      {children}
    </section>
  );
}

function WordingField({
  id,
  label,
  field,
  initial,
  onSubmit,
  disabled,
}: {
  id: string;
  label: string;
  field: "headline" | "offer" | "cta";
  initial: string;
  onSubmit: (text: string) => void;
  disabled: boolean;
}) {
  const [text, setText] = useState(initial);
  const max = WORDING_MAX[field];
  const op = wordingOp(field, text);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={text}
          aria-describedby={`${id}-count`}
          onChange={(e) => setText(Array.from(e.target.value).slice(0, max).join(""))}
          className="h-11"
          disabled={disabled}
        />
        <Button type="button" variant="outline" className="h-11" disabled={disabled || !op || text.trim() === initial} onClick={() => op && onSubmit(text)}>
          {T.apply}
        </Button>
      </div>
      <p id={`${id}-count`} className="text-xs text-muted-foreground">
        {T.counter(Array.from(text).length, max)}
      </p>
    </div>
  );
}

export function QuotedStep({ title, hint, q }: { title: string; hint: string; q: QuotedTweak }) {
  // A1: no active plan: no figure on the confirm and the confirm is held.
  const noPlan = useStudioNoPlan();
  if (!q.available) {
    return (
      <div className="space-y-1">
        <Button type="button" variant="outline" className="h-11 w-full justify-between" disabled>
          {title}
          <Badge variant="secondary">{STUDIO_COPY.comingSoon.chip}</Badge>
        </Button>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    );
  }
  if (!q.open) {
    return (
      <div className="space-y-1">
        <Button type="button" variant="outline" className="h-11 w-full" onClick={q.onOpen}>
          {title}
        </Button>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="text-sm font-medium">{title}</p>
      {q.asked && <p className="text-sm">{T.say.asked(q.asked)}</p>}
      <QuoteBlock
        state={q.quote.state}
        peaks={q.quote.peaks}
        kind="total"
        left={q.left}
        onRetry={q.quote.onRetry}
      />
      {q.refusal && <RefusalNote refusal={q.refusal} onRetry={q.onConfirm} onRequote={q.onClearRefusal} />}
      <div className="flex gap-2">
        <Button type="button" className="h-11 flex-1" disabled={q.quote.state !== "quote" || q.pending || noPlan} onClick={q.onConfirm}>
          <PeaksText>{q.quote.peaks !== undefined && !noPlan ? T.confirm(shownPeaks(q.quote.peaks)) : title}</PeaksText>
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={q.onCancel}>
          {T.cancel}
        </Button>
      </div>
    </div>
  );
}

function ColourGroup({ label, palette, chosen, disabled, onPick }: { label: string; palette: Swatch[]; chosen: string | undefined; disabled: boolean; onPick: (key: string) => void }) {
  return (
    <Group label={label}>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {palette.map((s) => (
          <button
            key={s.key}
            type="button"
            role="radio"
            aria-checked={chosen === s.key}
            disabled={disabled}
            onClick={() => onPick(s.key)}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              chosen === s.key && "border-primary bg-primary/10 font-medium",
            )}
          >
            <span aria-hidden="true" className="size-5 rounded-full border" style={{ backgroundColor: s.hex }} />
            {s.name}
          </button>
        ))}
      </div>
    </Group>
  );
}

/**
 * Change one part at a time (owner approved the drawing 2026-12-28): pick a part on the picture or by name, and only its controls show. Every control but two is
 * free: wording, colour, product, size and place re-render at once (no model). Another background and new wording are quoted, so each shows its own price and waits
 * for a confirm. The picture is dimmed (never blank) while a change is on its way. A refusal ("That wording doesn't fit...") is written here and nothing is lost.
 */
export function TweakPanelView(p: TweakPanelViewProps) {
  const { preview } = p;
  const off = !p.canMake || p.pending;
  const options = preview.wordingOptions;
  const part = shownPart(preview, p.part);
  const layer = partOf(preview, part);

  const has = partKeys(preview);
  // ★Every field stays mounted and is only hidden: words typed but not used yet survive a click on another part. A field starts again only when ITS words change.
  const words = (field: "headline" | "offer" | "cta") => (
    <WordingField
      key={`${field}-${preview[field] ?? ""}`}
      id={`studio-tweak-${field}`}
      label={T.words[field]}
      field={field}
      initial={preview[field] ?? ""}
      disabled={off}
      onSubmit={(text) => p.onOp({ op: `${field}.set`, text })}
    />
  );
  const colour = (role: "headline" | "offer" | "cta" | "plate", label: string) => (
    <ColourGroup label={label} palette={p.palette} chosen={swatchOf(p.palette, role === "plate" ? layer?.plateColor : layer?.color)} disabled={off} onPick={(paletteKey) => p.onOp({ op: "colour.set", role, paletteKey })} />
  );
  const place = (
    <Group label={T.position}>
      <div className="grid grid-cols-3 gap-2">
        {(["top", "middle", "bottom"] as const).map((pos) => (
          <Button key={pos} type="button" variant="outline" className={cn("h-11", preview.wordsPosition === pos && "border-primary bg-primary/10")} aria-pressed={preview.wordsPosition === pos} disabled={off} onClick={() => p.onOp({ op: "position.set", position: pos })}>
            {T[pos]}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{T.movesTogether}</p>
    </Group>
  );
  const free = <p className="text-sm text-muted-foreground">{T.free}</p>;

  return (
    <div className="space-y-5" data-slot="studio-tweak">
      {!p.hidePicture && (
        <div className={cn("mx-auto w-40 overflow-hidden rounded-md border transition-opacity motion-reduce:transition-none", p.pending && "opacity-50")} aria-busy={p.pending}>
          <PreviewImage preview={preview} alt={p.alt} />
        </div>
      )}
      {(preview.liked || preview.lapsedBecause) && <p className="text-sm text-muted-foreground">{preview.liked ? T.heartOn : T.heartOff}</p>}
      <p role="status" aria-live="polite" className="text-center text-sm text-muted-foreground">
        {p.pending ? T.working : (p.announcement ?? "")}
      </p>
      {p.error && <RefusalNote refusal={p.error} />}
      <ReadabilityHint preview={preview} proTools={p.proTools} />
      {wordsOverProduct(preview) && (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm" data-slot="studio-words-over-product">
          <p>{T.overProduct}</p>
          {preview.wordsPosition !== "top" && (
            <Button type="button" variant="outline" className="h-11" disabled={off} onClick={() => p.onOp({ op: "position.set", position: "top" })}>
              {T.moveToTop}
            </Button>
          )}
        </div>
      )}

      {p.say && (
        <SayChange
          {...p.say}
          onUndo={() => p.onOp({ op: "undo" })}
          // The Background part shows the same step: one confirm on the page, not two.
          background={part !== "scene" && (p.background.open || !p.background.available) ? <QuotedStep title={T.anotherBackground} hint={has.includes("product") ? T.anotherBackgroundHint : T.anotherBackgroundHintWords} q={p.background} /> : undefined}
        />
      )}

      <Group label={p.say?.available ? T.orChoosePart : T.choosePart}>
        <div role="group" aria-label={T.partsLabel} className="flex flex-wrap gap-2">
          {has.map((k) => (
            <Button key={k} type="button" variant="outline" className={cn("h-11", part === k && "border-primary bg-primary/10")} aria-pressed={part === k} onClick={() => p.onPart(k)}>
              {T.parts[k]}
            </Button>
          ))}
        </div>
      </Group>

      <div className="space-y-5" data-slot="studio-part" data-part={part}>
        {(["headline", "offer", "cta"] as const).filter((f) => has.includes(f)).map((f) => (
          <div key={f} hidden={part !== f}>
            {words(f)}
          </div>
        ))}
        {part === "headline" && (
          <>
            {options.length > 0 && (
              <div role="radiogroup" aria-label={T.wordingOptions} className="flex flex-wrap gap-2">
                {options.map((o, i) => (
                  <button
                    key={`${i}-${o.headline}`}
                    type="button"
                    role="radio"
                    aria-checked={preview.chosenOption === i}
                    disabled={off}
                    onClick={() => p.onOp({ op: "headline.option", index: i })}
                    className={cn(
                      "min-h-11 max-w-full rounded-md border px-3 py-2 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      preview.chosenOption === i ? "border-primary bg-primary/10 font-medium" : "bg-background",
                    )}
                  >
                    {o.headline}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="h-11 flex-1" disabled={off} onClick={() => p.onOp({ op: "text.shorter" })}>
                {T.shorter}
              </Button>
              <Button type="button" variant="outline" className="h-11 flex-1" disabled={off} onClick={() => p.onOp({ op: "text.longer" })}>
                {T.longer}
              </Button>
            </div>
            {colour("headline", T.colour)}
            {place}
            {free}
            {p.proTools && <QuotedStep title={T.newWording} hint={T.newWordingHint} q={p.wording} />}
          </>
        )}
        {part === "offer" && (
          <>
            {colour("offer", T.colour)}
            {place}
            {free}
          </>
        )}
        {part === "cta" && (
          <>
            {colour("plate", T.plateColour)}
            {colour("cta", T.wordColour)}
            {free}
          </>
        )}
        {part === "product" && (
          <>
            {p.products.length > 1 && (
              <div role="radiogroup" aria-label={T.swapProduct} className="flex flex-wrap gap-2">
                {p.products.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    role="radio"
                    aria-checked={preview.productId === pr.id}
                    disabled={off}
                    onClick={() => p.onOp({ op: "product.swap", productId: pr.id })}
                    className={cn(
                      "min-h-11 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      preview.productId === pr.id ? "border-primary bg-primary/10 font-medium" : "bg-background",
                    )}
                  >
                    {pr.title}
                  </button>
                ))}
              </div>
            )}
            <Group label={T.size}>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="h-11 flex-1" disabled={off} onClick={() => p.onOp({ op: "product.size", step: "smaller" })}>
                  {T.smaller}
                </Button>
                <Button type="button" variant="outline" className="h-11 flex-1" disabled={off} onClick={() => p.onOp({ op: "product.size", step: "bigger" })}>
                  {T.bigger}
                </Button>
              </div>
            </Group>
            <p className="text-sm text-muted-foreground">{T.realProduct}</p>
            {free}
          </>
        )}
        {part === "scene" && (
          <>
            {!has.includes("product") && <p className="text-sm">{T.wholePicture}</p>}
            <QuotedStep title={T.anotherBackground} hint={has.includes("product") ? T.anotherBackgroundHint : T.anotherBackgroundHintWords} q={p.background} />
          </>
        )}
        {(part === "logo" || part === "legal") && <p className="text-sm">{part === "logo" ? T.logoLocked : T.legalLocked}</p>}
      </div>

      <div className="flex flex-wrap gap-2 border-t pt-3">
        {p.proTools && p.onHistory ? (
          <Button type="button" variant="ghost" className="h-11" onClick={p.onHistory}>
            {T.seeHistory}
          </Button>
        ) : (
          <Button type="button" variant="ghost" className="h-11" disabled={off || !preview.canUndo} onClick={() => p.onOp({ op: "undo" })}>
            {T.undo}
          </Button>
        )}
        <Button type="button" variant="ghost" className="h-11" disabled={off} onClick={() => p.onOp({ op: "reset" })}>
          {T.reset}
        </Button>
      </div>
    </div>
  );
}

/** The sheet around the panel: a bottom sheet on a phone and a side panel on a larger screen. */
export function TweakSheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: React.ReactNode }) {
  const mobile = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={mobile ? "bottom" : "right"} className={cn("gap-3 overflow-y-auto p-4", mobile ? "max-h-[92dvh]" : "sm:max-w-md")}>
        <SheetHeader className="p-0">
          <SheetTitle>{T.title}</SheetTitle>
          <SheetDescription>{T.description}</SheetDescription>
        </SheetHeader>
        {children}
        <Button type="button" className="h-11" onClick={() => onOpenChange(false)}>
          {T.close}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
