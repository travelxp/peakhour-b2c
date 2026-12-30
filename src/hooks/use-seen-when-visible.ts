"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

/** On screen this long, so a notice scrolled past or flashed by is not "seen". */
export const SEEN_AFTER_MS = 1_000;

const posted = new Set<string>();
/** For tests. */
export const forgetPosted = () => posted.clear();

/**
 * Tells the api the notice was looked at, once. ★IT COUNTS AS THE NOTICE A PRICE MAY NOT RISE WITHOUT, so it is said only for what was really on screen: the element
 * at least half in view (or filling half the window) with the tab visible, for a moment. A prefetch, a hidden tab or a render that failed says nothing. The api
 * decides whether this person counts. `onSeen` runs once it is recorded: being told can be what opens the approval. Returns the ref to put on the notice.
 */
export function useSeenWhenVisible(id: string, alreadySeen: boolean, onSeen?: () => void): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const told = useRef(onSeen);
  useEffect(() => {
    told.current = onSeen;
  }, [onSeen]);
  useEffect(() => {
    if (!el || alreadySeen || typeof IntersectionObserver === "undefined") return;
    let inView = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const check = () => {
      if (!inView || document.visibilityState !== "visible") return stop();
      if (timer) return;
      // leaving view or hiding the tab stops the timer (above), so when it fires the notice has been there all along
      timer = setTimeout(() => {
        timer = null;
        if (posted.has(id)) return; // said once, however often it comes back into view
        posted.add(id);
        // a send that failed is not "said": the next time it is on screen it is sent again
        api.post(`/v1/billing/price-change/${encodeURIComponent(id)}/seen`, {}).then(
          () => told.current?.(),
          () => posted.delete(id),
        );
      }, SEEN_AFTER_MS);
    };
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1]!;
        inView = e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= (e.rootBounds?.height ?? Infinity) / 2);
        check();
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    io.observe(el);
    document.addEventListener("visibilitychange", check);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", check);
      stop();
    };
  }, [el, id, alreadySeen]);
  return setEl;
}
