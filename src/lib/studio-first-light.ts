import type { CreativeView } from "@/lib/api/creative-studio";
import { isLandedTile } from "@/lib/studio-flow";

/** One box of the waiting screen. `src` is the picture, once it is really there. */
export interface LightBox {
  id: string | null;
  state: "making" | "ready" | "failed";
  src: string | null;
}

/** A picture that is no longer being made: it came through unless the api says it failed, or no longer has it (the safety check stopped it). */
function endedBox(view: CreativeView, id: string): LightBox {
  // "Not for me" moves a picture to `earlier`: it came through, and it was charged.
  const p = view.previews.find((x) => x.id === id) ?? view.earlier?.find((x) => x.id === id);
  return p && (isLandedTile(p) || p.state === "skipped") ? { id, state: "ready", src: p.thumbUrl ?? p.imageUrl } : { id, state: "failed", src: null };
}

/**
 * The boxes of the press that is making pictures, in order; null when no such press is listed (the api closes a press a moment before the creative moves on).
 * ★ Only the api's own state turns a box: an api that doesn't list the press's pictures leaves every box "being made", never a guess.
 */
export function lightBoxes(view: CreativeView): LightBox[] | null {
  const job = view.jobs.find((j) => j.kind === "previews" || j.kind === "more");
  if (!job) return null;
  return job.pictures ? job.pictures.map((p) => (p.state === "rendering" ? { id: p.id, state: "making", src: null } : endedBox(view, p.id))) : unknownBoxes(job.total);
}

export const unknownBoxes = (total: number): LightBox[] => Array.from({ length: total }, () => ({ id: null, state: "making", src: null }));

/** The same boxes once the press has ended: each picture's last state. Null when the boxes were never known. */
export function settledBoxes(last: LightBox[], view: CreativeView): LightBox[] | null {
  if (last.length === 0 || last.some((b) => b.id === null)) return null;
  return last.map((b) => {
    const p = view.previews.find((x) => x.id === b.id);
    return p?.state === "rendering" ? { id: b.id, state: "making", src: null } : endedBox(view, b.id!);
  });
}

export const readyCount = (boxes: LightBox[]): number => boxes.filter((b) => b.state === "ready").length;
