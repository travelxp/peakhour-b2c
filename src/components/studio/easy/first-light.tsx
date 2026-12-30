"use client";

import { useCallback, useEffect, useId, useState } from "react";
import type { CreativeView } from "@/lib/api/creative-studio";
import { settledBoxes, type LightBox } from "@/lib/studio-first-light";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";

/** How long the last sunrise is shown before the page moves on to the options: the sun, then the picture opening. */
export const LAST_LIGHT_MS = 1900;
/** A slow download never holds the page longer than this. */
export const LAST_LIGHT_CAP_MS = 6000;

// Back ridge, front ridge. Every summit is at x=100, where the sun rises.
const RIDGES = [
  ["M0 150 L38 118 L58 132 L100 78 L132 120 L156 104 L200 146", "M0 176 L46 150 L92 172 L142 144 L200 178"],
  ["M0 138 L30 146 L66 104 L80 116 L100 82 L150 140 L172 128 L200 150", "M0 170 L60 158 L108 178 L160 152 L200 168"],
  ["M0 154 L52 124 L72 134 L100 74 L122 108 L138 98 L200 152", "M0 180 L40 160 L88 170 L150 150 L200 176"],
  ["M0 144 L24 126 L48 142 L100 80 L118 100 L160 136 L180 122 L200 138", "M0 168 L70 150 L116 176 L168 156 L200 172"],
] as const;

/**
 * "First light" (owner, 2026-12-29): one dawn per picture being made. The sun waits behind the peak and rises only when that picture is really there.
 * The scene is Peakhour's idea of a peak, not the logo: the logo is official artwork and is never redrawn or animated.
 */
export interface LightOptions {
  /** The line under each box; the plain "Being made" / "Ready" without it. */
  caption?: (box: LightBox, i: number) => string;
  /** Boxes in the shape of a feed post (4:5), for designed ads. */
  portrait?: boolean;
  label?: string;
}

export function FirstLight({ boxes, onShown, caption, portrait, label }: { boxes: LightBox[]; onShown?: () => void } & LightOptions) {
  /** Pictures that have loaded, or could not be. */
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  const settle = useCallback((id: string) => setSettled((s) => (s.has(id) ? s : new Set(s).add(id))), []);
  const all = boxes.every((b) => b.state !== "ready" || !b.src || settled.has(b.id!));
  useEffect(() => {
    if (all) onShown?.();
  }, [all, onShown]);
  return (
    <ul className={`grid list-none grid-cols-2 gap-3 p-0 ${boxes.length > 2 ? "md:grid-cols-4" : "max-w-xl"}`} aria-label={label ?? C.lightGroup} data-slot="first-light">
      {boxes.map((b, i) => (
        <Dawn key={i} box={b} at={i} onSettled={settle} caption={caption ? caption(b, i) : C.lightBox[b.state]} portrait={portrait} />
      ))}
    </ul>
  );
}

function Dawn({ box, at, onSettled, caption, portrait }: { box: LightBox; at: number; onSettled: (id: string) => void; caption: string; portrait?: boolean }) {
  const id = useId();
  // ★ The api signs a new address for the same picture on every read. The first one is kept, or each poll would download it again and replay the sunrise.
  const [pic, setPic] = useState<{ id: string; src: string; is: "loading" | "loaded" | "broken" } | null>(null);
  if (box.id && box.src && (pic?.id !== box.id || (pic.is === "broken" && pic.src !== box.src))) setPic({ id: box.id, src: box.src, is: "loading" });
  const mine = pic && pic.id === box.id ? pic : null;
  // The light opens onto a loaded picture, never onto an empty box. One that can't be loaded still has its sunrise: it was made.
  const light = box.state === "ready" && mine?.is === "loading" ? "making" : box.state;
  const end = (is: "loaded" | "broken") => {
    if (!mine) return;
    setPic({ ...mine, is });
    onSettled(mine.id);
  };
  const [back, front] = RIDGES[at % RIDGES.length]!;
  return (
    <li data-state={box.state}>
      <div className="first-light" data-light={light} data-shape={portrait ? "portrait" : undefined} style={{ "--first-light-delay": `${-1.2 * at}s` } as React.CSSProperties}>
        <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="first-light-sky-top" />
              <stop offset=".45" className="first-light-sky-mid" />
              <stop offset=".8" className="first-light-sky-low" />
            </linearGradient>
            <radialGradient id={`${id}-glow`}>
              <stop offset="0" className="first-light-glow-in" />
              <stop offset="1" className="first-light-glow-out" />
            </radialGradient>
            <linearGradient id={`${id}-sun`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="first-light-sun-in" />
              <stop offset="1" className="first-light-sun-out" />
            </linearGradient>
          </defs>
          <rect width="200" height="200" fill={`url(#${id}-sky)`} />
          <circle className="first-light-glow" cx="100" cy="132" r="88" fill={`url(#${id}-glow)`} />
          <path className="first-light-arc" d="M66 62 A44 44 0 0 1 134 62" />
          <path className="first-light-arc" d="M54 50 A60 60 0 0 1 146 50" />
          <path className="first-light-arc" d="M42 38 A76 76 0 0 1 158 38" />
          <circle className="first-light-sun" cx="100" cy="66" r="22" fill={`url(#${id}-sun)`} />
          <path d={`${back} V200 H0 Z`} className="first-light-ridge" />
          <path className="first-light-edge" pathLength={100} d={back} />
          <path d={`${front} V200 H0 Z`} className="first-light-ground" />
        </svg>
        {mine && mine.is !== "broken" && (
          // eslint-disable-next-line @next/next/no-img-element -- merchant media stays off the optimiser (see MediaImage)
          <img src={mine.src} alt="" className="first-light-picture" onLoad={() => end("loaded")} onError={() => end("broken")} />
        )}
      </div>
      <span className="block px-0.5 pt-1.5 text-xs text-muted-foreground">{caption}</span>
    </li>
  );
}

export interface Waiting {
  creativeId: string;
  title: string;
  boxes: LightBox[];
}

/**
 * The boxes to show, or null. `now` is the press being made, `view` the creative once it is no longer listed. The api ends a press as its last picture lands, so the page would
 * leave before that sunrise: the boxes stay until every picture has loaded and its sunrise is over. Only for a press seen being made here, and not at all with reduced motion.
 */
export function useFirstLight(now: Waiting | null, view: CreativeView | undefined, ended: boolean): { waiting: Waiting | null; onShown: () => void } {
  const [kept, setKept] = useState<Waiting | null>(null);
  const [shown, setShown] = useState(false);
  // Compared by picture and state: the object, and each picture's signed address, are new on every read.
  const key = (w: Waiting | null) => w && JSON.stringify([w.creativeId, w.title, w.boxes.map((b) => [b.id, b.state])]);
  if (now && key(now) !== key(kept)) {
    setKept(now);
    setShown(false);
  }
  const boxes = !now && kept && view && kept.creativeId === view.id ? settledBoxes(kept.boxes, view) : null;
  const over = ended && boxes !== null;
  useEffect(() => {
    if (!over) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setKept(null), still ? 0 : shown ? LAST_LIGHT_MS : LAST_LIGHT_CAP_MS);
    return () => clearTimeout(timer);
  }, [over, shown]);
  const onShown = useCallback(() => {
    if (over) setShown(true);
  }, [over]);
  return { waiting: now ?? (kept && boxes ? { ...kept, boxes } : null), onShown };
}
