import { useSyncExternalStore } from "react";

/**
 * The Drive page header's "Read my website" button and the Brand Kit tab are in different components. The button only asks; the tab, which holds the
 * website pre-fill and its review, answers. The same door as `openAddSpace`: a button imports only this file, never the tab.
 */
export const READ_WEBSITE_EVENT = "peakhour:drive-read-website";

export function askReadWebsite(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(READ_WEBSITE_EVENT));
}

// What the tab can do with the ask right now. The tab (which knows the kit and the pre-fill) says; the header button listens: it is off while the kit loads or
// the website is being read or reviewed, and it is not drawn at all when there is nothing to read (no website on file) or the person may only look.
export type ReadWebsiteState = "loading" | "busy" | "ready" | "no-website" | "view-only";
let state: ReadWebsiteState = "loading";
const listeners = new Set<() => void>();

export function setReadWebsiteState(next: ReadWebsiteState): void {
  if (state === next) return;
  state = next;
  for (const l of listeners) l();
}

export function useReadWebsiteState(): ReadWebsiteState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => "loading" as ReadWebsiteState,
  );
}
