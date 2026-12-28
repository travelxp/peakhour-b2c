"use client";

import { useState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BrandPrefill } from "@/lib/api/brand-kit";
import {
  colorSourceLabel,
  fontHint,
  logoSourceLabel,
  prefillSummary,
  selectionCount,
  type PrefillSelection,
} from "@/lib/brand-kit";

/**
 * The review step of a website pre-fill (Peakhour Drive B2). Peakhour reads the page; the person decides. Nothing here writes: "Use these"
 * hands the ticked suggestions to the editor, which shows them as unsaved changes (the page) or saves them (onboarding).
 */

export type PrefillState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: BrandPrefill; selection: PrefillSelection; applying: boolean; notice?: string };

export interface PrefillReviewProps {
  state: Exclude<PrefillState, { status: "idle" }>;
  /** What the confirm button says: "Use these" in the editor, "Save and continue" in onboarding. */
  confirmLabel: string;
  onToggleColor: (hex: string) => void;
  onToggleLogo: (url: string) => void;
  onConfirm: () => void;
  onDismiss: () => void;
  onRetry: () => void;
  /** The caller is busy with what happens after the confirm (saving): nothing here may be pressed until it is done. */
  busy?: boolean;
  /** The onboarding step's look (owner, 2026-12-28): larger tiles, the way on at the right, and one way to skip. The Drive tab leaves it off. */
  setup?: boolean;
}

const TILE = "flex min-h-11 cursor-pointer flex-col gap-1 rounded-lg border p-2 text-xs has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50";

/** A suggestion's tile: ticked has a dark edge; unticked fades in Drive, and stays plain in onboarding so a pale colour can still be judged. */
function tileClass(on: boolean, setup: boolean): string {
  if (!setup) return cn(TILE, on ? "border-primary" : "opacity-60");
  return cn(TILE, "gap-2", on && "border-primary not-has-[:focus-visible]:ring-1 ring-primary ring-inset");
}

/** A <legend> takes no part in its fieldset's flex gap, so onboarding gives it its own space below. */
function legendClass(setup: boolean): string {
  return setup ? "pb-1.5 text-[13px] font-semibold" : "text-xs font-semibold tracking-wide text-muted-foreground";
}

/** A suggested logo as the browser sees it. A site can refuse to be hot-linked, so a preview that will not load says so and stays tickable: the server fetches it differently. */
function LogoPreview({ url }: { url: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="flex h-16 items-center justify-center overflow-hidden rounded-md bg-muted text-center text-xs text-muted-foreground">
      {broken ? (
        "No preview"
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a suggestion from the customer's own site: not ours to optimise or allow-list
        <img src={url} alt="" className="max-h-full max-w-full object-contain" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      )}
    </span>
  );
}

export function PrefillReview({ state, confirmLabel, onToggleColor, onToggleLogo, onConfirm, onDismiss, onRetry, busy = false, setup = false }: PrefillReviewProps) {
  if (state.status === "loading") {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Reading your website…
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-card p-4 text-sm">
        <span>{state.message}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
          {!setup && (
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              Close
            </Button>
          )}
        </div>
      </div>
    );
  }

  const { data, selection, notice } = state;
  const applying = state.applying || busy;
  const count = selectionCount(selection);
  const hint = fontHint(data);
  const nothing = data.colors.length === 0 && data.logos.length === 0;
  return (
    <section aria-label="Review what we found" className={cn("flex flex-col rounded-xl border bg-card p-4", setup ? "gap-3.5 sm:p-[18px]" : "gap-4")}>
      <div>
        <h2 className={setup ? "font-display text-base font-semibold" : "text-[15px] font-semibold"}>Review what we found</h2>
        <p className="mt-1 text-sm text-muted-foreground">{prefillSummary(data)}</p>
      </div>

      {data.colors.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className={legendClass(setup)}>Colours</legend>
          <div className={cn("grid gap-2", setup ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-[repeat(auto-fill,minmax(112px,1fr))]")}>
            {data.colors.map((c) => {
              const on = selection.colors.includes(c.hex);
              return (
                <label
                  key={c.hex}
                  className={tileClass(on, setup)}
                  title={colorSourceLabel(c.source)}
                >
                  <span className={cn("rounded-md border", setup ? "h-11" : "h-9")} style={{ background: c.hex }} aria-hidden="true" />
                  <span className="flex items-center gap-1.5">
                    <input type="checkbox" className="size-4 accent-primary" checked={on} onChange={() => onToggleColor(c.hex)} />
                    <span className="font-mono">{c.hex}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {data.logos.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className={legendClass(setup)}>Logos</legend>
          <p className="text-xs text-muted-foreground">A logo you keep is added to Drive as a Published image.</p>
          <div className={cn("grid gap-2", setup ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-[repeat(auto-fill,minmax(132px,1fr))]")}>
            {data.logos.map((l) => {
              const on = selection.logos.includes(l.url);
              return (
                <label
                  key={l.url}
                  className={tileClass(on, setup)}
                >
                  <LogoPreview url={l.url} />
                  <span className="flex items-center gap-1.5">
                    <input type="checkbox" className="size-4 accent-primary" checked={on} onChange={() => onToggleLogo(l.url)} />
                    <span>{logoSourceLabel(l.source)}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}

      {setup ? (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          {nothing ? (
            <Button className="h-11 text-[14.5px] font-semibold sm:ml-auto" onClick={onDismiss} disabled={applying}>
              Continue without a kit <ArrowRight aria-hidden="true" />
            </Button>
          ) : (
            <>
              <Button variant="ghost" className="h-11 text-muted-foreground sm:h-9" onClick={onDismiss} disabled={applying}>
                Skip for now
              </Button>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {count === 0 && <span className="text-sm text-muted-foreground">Tick at least one to continue.</span>}
                <Button className="h-11 text-[14.5px] font-semibold" onClick={onConfirm} disabled={applying || count === 0}>
                  {applying ? (
                    <>
                      <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Adding…
                    </>
                  ) : (
                    <>
                      {confirmLabel} <ArrowRight aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onConfirm} disabled={applying || count === 0}>
            {applying ? (
              <>
                <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Adding…
              </>
            ) : (
              <>
                <Check aria-hidden="true" /> {confirmLabel}
              </>
            )}
          </Button>
          <Button variant="ghost" onClick={onDismiss} disabled={applying}>
            {nothing ? "Close" : "Not now"}
          </Button>
          {!nothing && count === 0 && <span className="text-sm text-muted-foreground">Tick at least one to continue.</span>}
        </div>
      )}
    </section>
  );
}
