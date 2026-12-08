"use client";

import { Suspense, lazy } from "react";

/**
 * Ask's messages. The toast code (ui-sdk Toast, in ask-toast-region.tsx) is loaded on demand so the first load of Ask does not carry it (bundle budget): the region
 * mounts as soon as it arrives, and a message raised before that waits for the same code, so none is lost.
 */
const loadRegion = () => import("@/components/ask/ask-toast-region");
const Region = lazy(() => loadRegion().then((m) => ({ default: m.AskToastRegion })));

export function askToast(title: string, description?: string) {
  void loadRegion().then((m) => m.showAskToast(title, description));
}

export function AskToasts() {
  return (
    <Suspense fallback={null}>
      <Region />
    </Suspense>
  );
}
