"use client";

import { useEffect, useId, useState } from "react";
import type { LightBox } from "@/lib/studio-first-light";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";

/** How long the last sunrise is shown before the page moves on to the options: the sun, then the picture opening. */
export const LAST_LIGHT_MS = 1900;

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
export function FirstLight({ boxes }: { boxes: LightBox[] }) {
  return (
    <ul className={`grid list-none grid-cols-2 gap-3 p-0 ${boxes.length > 2 ? "md:grid-cols-4" : "max-w-xl"}`} aria-label={C.lightGroup} data-slot="first-light">
      {boxes.map((b, i) => (
        <Dawn key={i} box={b} at={i} />
      ))}
    </ul>
  );
}

function Dawn({ box, at }: { box: LightBox; at: number }) {
  const id = useId();
  // The light opens onto a loaded picture, never onto an empty box.
  const [loaded, setLoaded] = useState<string | null>(null);
  const light = box.state === "ready" && box.src !== null && loaded !== box.src ? "making" : box.state;
  const [back, front] = RIDGES[at % RIDGES.length]!;
  return (
    <li data-state={box.state}>
      <div className="first-light" data-light={light} style={{ "--first-light-delay": `${-1.2 * at}s` } as React.CSSProperties}>
        <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2b1c10" />
              <stop offset=".45" stopColor="#6b3d14" />
              <stop offset=".8" stopColor="#d97a06" />
            </linearGradient>
            <radialGradient id={`${id}-glow`}>
              <stop offset="0" stopColor="#ffc94f" stopOpacity=".9" />
              <stop offset="1" stopColor="#ffc94f" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${id}-sun`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff0c2" />
              <stop offset="1" stopColor="#f0a821" />
            </linearGradient>
          </defs>
          <rect width="200" height="200" fill={`url(#${id}-sky)`} />
          <circle className="first-light-glow" cx="100" cy="132" r="88" fill={`url(#${id}-glow)`} />
          <path className="first-light-arc" d="M66 62 A44 44 0 0 1 134 62" />
          <path className="first-light-arc" d="M54 50 A60 60 0 0 1 146 50" />
          <path className="first-light-arc" d="M42 38 A76 76 0 0 1 158 38" />
          <circle className="first-light-sun" cx="100" cy="66" r="22" fill={`url(#${id}-sun)`} />
          <path d={`${back} V200 H0 Z`} fill="#4a2a10" />
          <path className="first-light-edge" pathLength={100} d={back} />
          <path d={`${front} V200 H0 Z`} fill="#23160b" />
        </svg>
        {box.src && (
          // eslint-disable-next-line @next/next/no-img-element -- merchant media stays off the optimiser (see MediaImage)
          <img src={box.src} alt="" className="first-light-picture" onLoad={() => setLoaded(box.src)} />
        )}
      </div>
      <span className="block px-0.5 pt-1.5 text-xs text-muted-foreground">{C.lightBox[box.state](at + 1)}</span>
    </li>
  );
}

/**
 * The api ends a press as its last picture lands, so the page would leave before that sunrise. This keeps the boxes on screen for one more moment.
 * Only for a press seen being made here, and not at all with reduced motion.
 */
export function useLastLight<T>(now: T | null): T | null {
  const [kept, setKept] = useState<T | null>(null);
  // Compared by content: `now` is a new object on every render.
  if (now !== null && JSON.stringify(now) !== JSON.stringify(kept)) setKept(now);
  const over = now === null && kept !== null;
  useEffect(() => {
    if (!over) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setKept(null), still ? 0 : LAST_LIGHT_MS);
    return () => clearTimeout(timer);
  }, [over]);
  return over ? kept : null;
}
