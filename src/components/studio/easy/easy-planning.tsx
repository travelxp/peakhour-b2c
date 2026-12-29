"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductPicker } from "@/components/studio/product-picker";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";
import { CARD } from "@/components/studio/easy/easy-start";
import type { Planning } from "@/components/studio/easy/use-easy-planning";

/** The live lines, a polite log of what the api says it is doing; then at most one question, or the error. */
export function PlanningCard({ planning, onAnswer, onRetry, onCancel }: { planning: Planning; onAnswer: (productId: string) => void; onRetry: () => void; onCancel: () => void }) {
  const [picking, setPicking] = useState(false);
  const q = planning.question;
  return (
    <section className={CARD} aria-labelledby="studio-easy-planning" data-slot="studio-easy-planning">
      <h2 id="studio-easy-planning" tabIndex={-1} className="font-display text-xl font-semibold">
        {C.planningTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{C.asked(planning.request.text)}</p>
      <ul role="log" aria-live="polite" aria-label={C.log} className="min-h-24 space-y-2.5 text-[15px]">
        {planning.lines.map((l, i) => (
          <li key={i}>✓ {l.text}</li>
        ))}
      </ul>
      {!q && !planning.error && <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
      {q && (
        <div role="group" aria-label={C.questionTitle} className="space-y-2 rounded-lg border p-3">
          <p className="font-semibold">{C.questionTitle}</p>
          <p className="text-sm">{q.text}</p>
          <div className="flex flex-wrap gap-2">
            {q.choices.map((c) => (
              <Button key={c.productId ?? c.label} type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => (c.productId ? onAnswer(c.productId) : setPicking(true))}>
                {c.label}
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{C.questionNote}</p>
          <ProductPicker open={picking} onOpenChange={setPicking} selected={[]} max={1} onChange={(ids) => ids[0] && onAnswer(ids[0])} />
        </div>
      )}
      {planning.error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <p>{planning.error}</p>
          <Button type="button" variant="outline" size="sm" className="h-11" onClick={onRetry}>
            {C.tryAgain}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" className="h-11" onClick={onCancel}>
          {C.cancel}
        </Button>
        <span className="text-sm text-muted-foreground">{C.planFree}</span>
      </div>
    </section>
  );
}
