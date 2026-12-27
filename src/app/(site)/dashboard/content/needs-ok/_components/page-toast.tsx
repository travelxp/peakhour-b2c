"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PageToast } from "@/hooks/use-needs-ok-actions";

const SHOWN_MS = 5000;
const SHOWN_WITH_WORDS_MS = 8000;

/**
 * The message at the foot of the page after a decision. Undo stays for 5 seconds (the api keeps it for 15); the timer waits while the pointer
 * or keyboard focus is on the message, so Undo is never taken away from someone reaching for it. A refused Undo is said in the same place.
 * `onDismiss(id)` closes only the message with that id, so a late Undo never closes a newer message. It must be stable (useCallback): the timer restarts when it changes.
 */
export function PageToastView({ toast, onDismiss }: { toast: PageToast | null; onDismiss: (id: number) => void }) {
  // keyed by id: a new message starts with a fresh timer and no leftover Undo state
  // one wrapper that stays in the page, so a screen reader that watches it hears each new message
  return <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-3">{toast ? <ToastBody key={toast.id} toast={toast} onDismiss={onDismiss} /> : null}</div>;
}

function ToastBody({ toast, onDismiss }: { toast: PageToast; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (paused || busy) return;
    const t = setTimeout(() => onDismiss(toast.id), problem || !toast.undo ? SHOWN_WITH_WORDS_MS : SHOWN_MS);
    return () => clearTimeout(t);
  }, [paused, busy, problem, toast.id, toast.undo, onDismiss]);

  const bad = toast.tone === "error" || problem !== null;
  return (
    <div
        data-slot="needs-ok-toast"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className={`pointer-events-auto flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3.5 py-2 text-sm shadow-lg motion-safe:animate-in motion-safe:fade-in ${bad ? "bg-destructive text-white" : "bg-foreground text-background"}`}
      >
        <span>{problem ?? toast.message}</span>
        {toast.link && !problem ? <Link href={toast.link.href} className="underline underline-offset-2">{toast.link.label}</Link> : null}
        {toast.undo && !problem ? (
          <button
            type="button"
            disabled={busy}
            className="rounded underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            onClick={async () => {
              setBusy(true);
              const words = await toast.undo!();
              if (words) {
                setProblem(words);
                setBusy(false);
              } else onDismiss(toast.id);
            }}
          >
            {busy ? "Undoing…" : "Undo"}
          </button>
        ) : null}
    </div>
  );
}
