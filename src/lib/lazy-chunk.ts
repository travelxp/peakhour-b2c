import type { ComponentType } from "react";

/**
 * Loader for a dashboard-shell widget that is not needed for first paint (next/dynamic). If its chunk cannot be fetched (a deploy
 * replaced it under an open tab, or the network dropped) it is tried once more, then the widget renders nothing instead of throwing:
 * a thrown chunk error would take the whole dashboard down to error.tsx. A reload brings the widget back.
 */
export function chunkOrNothing<P extends object>(load: () => Promise<ComponentType<P>>): () => Promise<ComponentType<P>> {
  const nothing: ComponentType<P> = () => null;
  return async () => {
    try {
      return await load();
    } catch {
      try {
        return await load();
      } catch {
        return nothing;
      }
    }
  };
}

/** Warm a chunk early. Never rejects, so a failed warm-up is not an unhandled rejection; the real load retries. */
export function warmChunk(load: () => Promise<unknown>): void {
  void load().catch(() => undefined);
}
