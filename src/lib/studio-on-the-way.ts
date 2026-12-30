// ★Small: the Shortlist and batch pages take this along.
import { useCallback, useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * The ads whose final is being bought right now, held once for the whole of Studio: every sheet and the Make page read it, and leaving a screen does not forget it.
 * It is only for being clear. What stops a second charge is the api, which takes each preview before anything is queued.
 */
interface Held {
  keys: ReadonlySet<string>;
  listeners: Set<() => void>;
}

const records = new WeakMap<QueryClient, Held>();
const NONE: ReadonlySet<string> = new Set();

const recordOf = (qc: QueryClient): Held => {
  let r = records.get(qc);
  if (!r) records.set(qc, (r = { keys: NONE, listeners: new Set() }));
  return r;
};
const keyOf = (businessId: string, previewId: string) => `${businessId}:${previewId}`;

export function holdOnItsWay(qc: QueryClient, businessId: string, previewIds: readonly string[], on: boolean): void {
  const r = recordOf(qc);
  const keys = new Set(r.keys);
  for (const id of previewIds) {
    if (on) keys.add(keyOf(businessId, id));
    else keys.delete(keyOf(businessId, id));
  }
  r.keys = keys;
  r.listeners.forEach((f) => f());
}

export const isOnItsWay = (qc: QueryClient, businessId: string, previewId: string): boolean => recordOf(qc).keys.has(keyOf(businessId, previewId));

/** `isOnItsWay`, drawn again when the record changes. */
export function useOnItsWay(qc: QueryClient, businessId: string): (previewId: string) => boolean {
  const subscribe = useCallback(
    (f: () => void) => {
      const { listeners } = recordOf(qc);
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    [qc],
  );
  const keys = useSyncExternalStore(
    subscribe,
    () => recordOf(qc).keys,
    () => NONE,
  );
  return (previewId) => keys.has(keyOf(businessId, previewId));
}

/** How long a press for finals, and the reading of the lists after it, are waited for. */
export const FINALS_LIMIT_MS = 90_000;

/** ★No answer in time is a lost answer (status 0), never a refusal: it may still have been taken. */
export function withTimeLimit<T>(work: Promise<T>, ms: number = FINALS_LIMIT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError("NETWORK", "No answer came in time.", 0)), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Settles once none of these is held: the press that held them has read what is there, or given up reading. */
export function whenLetGo(qc: QueryClient, businessId: string, previewIds: readonly string[]): Promise<void> {
  const r = recordOf(qc);
  const held = () => previewIds.some((id) => r.keys.has(keyOf(businessId, id)));
  if (!held()) return Promise.resolve();
  return new Promise((resolve) => {
    const seen = () => {
      if (held()) return;
      r.listeners.delete(seen);
      resolve();
    };
    r.listeners.add(seen);
  });
}
