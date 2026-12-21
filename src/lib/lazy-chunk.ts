import { useEffect, type ComponentType } from "react";
import { toast } from "sonner";

/**
 * Loaders for dashboard-shell widgets that are not needed for first paint (next/dynamic).
 *
 * A chunk can fail to load (a deploy replaced it under an open tab, or the network dropped). Thrown out of a dynamic component, that
 * would take the whole dashboard down to error.tsx, so a CHUNK-LOAD failure renders a fallback instead. Nothing else is caught:
 * any other error is rethrown for error.tsx and monitoring. Every caught error is logged.
 *
 * No in-loader retry, on purpose. Turbopack's runtime (checked in the Next 16.4 build output) already retries a chunk once itself, for a
 * network-type failure only, and then drops the failed chunk from its cache and rejects. A second import() right after would only hit
 * the same dead URL: after a deploy the old chunk file is gone for good, so the only recovery is a reload. The fallbacks say so.
 */
export function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: unknown; message?: unknown };
  if (e.name === "ChunkLoadError") return true;
  return typeof e.message === "string" && /Loading chunk|Failed to load chunk|dynamically imported module/i.test(e.message);
}

export function chunkOr<P extends object>(
  load: () => Promise<ComponentType<P>>,
  Fallback: ComponentType<P> | null,
): () => Promise<ComponentType<P>> {
  return async () => {
    try {
      return await load();
    } catch (err) {
      console.error("dashboard chunk failed to load", err);
      if (!isChunkLoadError(err)) throw err;
      return Fallback ?? (() => null);
    }
  };
}

/** For a widget that is passive (it draws nothing until data arrives): a failed load shows nothing. */
export const chunkOrNothing = <P extends object>(load: () => Promise<ComponentType<P>>) => chunkOr(load, null);

export const CHUNK_FAILED_MESSAGE = "Couldn't open this. Reload the page.";

/**
 * Fallback for anything a click opens (a dialog): when it is asked to open, say it could not, offer Reload, and close it again so the
 * click is never silently dead.
 */
export function ChunkFailedDialog({ open, onOpenChange }: { open?: boolean; onOpenChange?: (open: boolean) => void }) {
  useEffect(() => {
    if (!open) return;
    toast.error(CHUNK_FAILED_MESSAGE, { action: { label: "Reload", onClick: () => window.location.reload() } });
    onOpenChange?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to `open` turning true only
  }, [open]);
  return null;
}

/** Warm a chunk early. Never rejects, so a failed warm-up is not an unhandled rejection; the real load reports it. */
export function warmChunk(load: () => Promise<unknown>): void {
  void load().catch((err) => console.error("dashboard chunk warm-up failed", err));
}
