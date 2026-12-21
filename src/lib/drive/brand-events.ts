import { useSyncExternalStore } from "react";

/**
 * The Drive page header's "Read my website" button and the Brand Kit tab are in different components. The button only asks; the tab, which holds the
 * website pre-fill and its review, answers. The same door as `openAddSpace`: a button imports only this file, never the tab.
 */
export const READ_WEBSITE_EVENT = "peakhour:drive-read-website";

export function askReadWebsite(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(READ_WEBSITE_EVENT));
}

// Whether the tab can take the ask right now. The tab (which knows the kit and the pre-fill) says; the header button listens, so it is off while the kit has not
// loaded, while the website is being read, and while its review is open or being applied.
let ready = false;
const listeners = new Set<() => void>();

export function setReadWebsiteReady(next: boolean): void {
  if (ready === next) return;
  ready = next;
  for (const l of listeners) l();
}

export function useReadWebsiteReady(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => ready,
    () => false,
  );
}
