"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RefusalNote } from "@/components/studio/refusal-note";
import { QuoteBlock, useStudioNoPlan, type QuoteBlockState } from "@/components/studio/studio-quote";
import type { TypedChangeResult } from "@/lib/api/creative-studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import type { StudioRefusal } from "@/lib/studio-flow";
import { shownPeaks } from "@/lib/studio-peaks";
import { PeaksText } from "@/components/peaks/peaks-text";

const S = STUDIO_COPY.tweak.say;
export const SAY_MAX = 200;

/** What the last request did. It belongs to one look: any later change puts it away. */
export type SayAnswer = Pick<TypedChangeResult, "changed" | "left" | "background"> & { layoutVersion: number };

export interface SayChangeProps {
  /** Is typing switched on? false = "Coming soon", never a price. */
  available: boolean;
  quote: { state: QuoteBlockState; peaks?: number; onRetry: () => void };
  examples: string[];
  /** Something is changing the picture, this request or a click: nothing else can be asked. */
  disabled: boolean;
  /** Only this request, for its own "Reading…" line. */
  pending: boolean;
  /** What is in the box. The page keeps it: it empties when the request was read, and stays on a refusal. */
  text: string;
  onText: (text: string) => void;
  onSay: (text: string) => void;
  refusal?: StudioRefusal;
  onClearRefusal: () => void;
  answer?: SayAnswer;
  onUndo: () => void;
  /** The priced step of a new background, when the request asked for one. */
  background?: React.ReactNode;
}

/**
 * "Say what to change" (owner approved the drawing 2026-12-28): the changes a click makes, asked for in plain words. The price is on the button, because every request is charged,
 * even one that asks for a locked part, and the line under it says so. The answer lists what changed and what was left, and one press takes all of it back.
 */
export function SayChange(p: SayChangeProps) {
  const { text } = p;
  const noPlan = useStudioNoPlan();
  if (!p.available) {
    return (
      <section className="space-y-1" data-slot="studio-say" data-state="coming_soon">
        <h3 className="flex items-center justify-between text-sm font-medium">
          {S.label}
          <Badge variant="secondary">{STUDIO_COPY.comingSoon.chip}</Badge>
        </h3>
        <p className="text-xs text-muted-foreground">{S.soon}</p>
      </section>
    );
  }
  const priced = p.quote.state === "quote" && p.quote.peaks !== undefined && !noPlan;
  const ready = priced && !p.disabled && text.trim() !== "";
  const submit = () => {
    if (ready) p.onSay(text.trim());
  };
  const a = p.answer;
  return (
    <section className="space-y-3 rounded-lg border p-3" data-slot="studio-say">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Label htmlFor="studio-say">{S.label}</Label>
        <Input id="studio-say" value={text} maxLength={SAY_MAX} autoComplete="off" placeholder={p.examples[0]} aria-describedby="studio-say-hint" className="h-11" disabled={p.disabled} onChange={(e) => p.onText(e.target.value)} />
        <Button type="submit" className="h-11 w-full" disabled={!ready}>
          <PeaksText>{priced ? S.go(shownPeaks(p.quote.peaks!)) : S.goNoPrice}</PeaksText>
        </Button>
        <p id="studio-say-hint" className="text-xs text-muted-foreground">
          {S.charged}
        </p>
      </form>
      {(p.quote.state === "unavailable" || (noPlan && p.quote.state === "quote")) && <QuoteBlock state={p.quote.state} peaks={p.quote.peaks} left={null} onRetry={p.quote.onRetry} />}
      {p.examples.length > 0 && (
        <div role="group" aria-label={S.examples} className="flex flex-wrap gap-2">
          {p.examples.map((x) => (
            <Button
              key={x}
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal text-start"
              disabled={p.disabled}
              onClick={() => {
                p.onText(x);
                document.getElementById("studio-say")?.focus();
              }}
            >
              {x}
            </Button>
          ))}
        </div>
      )}
      {p.refusal && <RefusalNote refusal={p.refusal} onRetry={submit} onRequote={p.onClearRefusal} />}
      <div aria-live="polite" data-slot="studio-say-answer" className="space-y-2 text-sm empty:hidden">
        {p.pending && <p className="text-muted-foreground">{S.reading}</p>}
        {!p.pending && a && a.changed.length > 0 && (
          <div>
            <p className="font-medium">{S.changed}</p>
            <ul className="list-disc ps-5">
              {a.changed.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
        {!p.pending && a?.left.map((x) => <p key={x}>{x}</p>)}
        {!p.pending && a?.background && p.background}
        {!p.pending && a && a.changed.length > 0 && (
          <Button type="button" variant="outline" className="h-11" disabled={p.disabled} onClick={p.onUndo}>
            {S.undo(a.changed.length)}
          </Button>
        )}
      </div>
    </section>
  );
}
