"use client";

import { Suspense, lazy, useEffect, useSyncExternalStore } from "react";
import { LazyBoundary } from "@/components/ask/lazy-boundary";

/**
 * Ask's messages. The toast code (ui-sdk Toast, in ask-toast-region.tsx) is loaded on demand so the first load of Ask does not carry it (bundle budget): the region
 * mounts as soon as it arrives, and a message raised before that waits for the same code, so none is lost. If the code cannot load at all, the message shows as
 * plain text in a polite live region instead of being dropped.
 */
const loadRegion = () => import("@/components/ask/ask-toast-region");
const Region = lazy(() => loadRegion().then((m) => ({ default: m.AskToastRegion })));

type Plain = { title: string; description?: string } | null;
let plain: Plain = null;
let clearTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function setPlain(next: Plain) {
  plain = next;
  clearTimeout(clearTimer);
  if (next) clearTimer = setTimeout(() => setPlain(null), 8000);
  for (const l of listeners) l();
}

export function askToast(title: string, description?: string) {
  loadRegion().then(
    (m) => m.showAskToast(title, description),
    () => setPlain({ title, ...(description ? { description } : {}) }),
  );
}

function PlainMessage() {
  const msg = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => plain,
    () => null,
  );
  useEffect(() => () => clearTimeout(clearTimer), []);
  return (
    <div role="status" aria-live="polite" className={msg ? "fixed bottom-4 right-4 z-[60] w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-destructive/40 bg-card p-3 text-sm shadow-lg" : "sr-only"}>
      {msg && (
        <>
          <p className="font-medium">{msg.title}</p>
          {msg.description && <p className="text-micro text-muted-foreground">{msg.description}</p>}
        </>
      )}
    </div>
  );
}

export function AskToasts() {
  return (
    <>
      <LazyBoundary fallback={() => null}>
        <Suspense fallback={null}>
          <Region />
        </Suspense>
      </LazyBoundary>
      <PlainMessage />
    </>
  );
}
