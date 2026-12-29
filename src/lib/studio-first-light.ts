import type { CreativeView } from "@/lib/api/creative-studio";
import { isLandedTile } from "@/lib/studio-flow";

/** One box of the waiting screen. `src` is the picture, once it is really there. */
export interface LightBox {
  id: string | null;
  state: "making" | "ready" | "failed";
  src: string | null;
}

const making = (): LightBox => ({ id: null, state: "making", src: null });

function boxFor(view: CreativeView, id: string, state: string): LightBox {
  if (state === "rendering") return { id, state: "making", src: null };
  const p = view.previews.find((x) => x.id === id);
  // A picture the safety check stopped is in the press but not in `previews`.
  return p && isLandedTile(p) ? { id, state: "ready", src: p.thumbUrl ?? p.imageUrl } : { id, state: "failed", src: null };
}

/**
 * The boxes of the press that is making pictures, in order.
 * ★ Only the api's own state turns a box: an api that doesn't list the press's pictures leaves every box "being made", never a guess.
 */
export function lightBoxes(view: CreativeView, total: number): LightBox[] {
  const job = view.jobs.find((j) => j.kind === "previews" || j.kind === "more");
  const known = (job?.pictures ?? []).map((p) => boxFor(view, p.id, p.state));
  return [...known, ...Array.from({ length: Math.max(0, total - known.length) }, making)];
}

/** The same boxes once the press has ended (it is no longer listed): each picture's last state. Null when the boxes were never known. */
export function settledBoxes(last: LightBox[], view: CreativeView): LightBox[] | null {
  if (last.length === 0 || last.some((b) => b.id === null)) return null;
  return last.map((b) => boxFor(view, b.id!, "ended"));
}
