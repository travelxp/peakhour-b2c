"use client";

import type { PreviewView } from "@/lib/api/creative-studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import type { PartKey } from "@/lib/studio-parts";
import { cn } from "@/lib/utils";

const T = STUDIO_COPY.tweak;
const pct = (v: number) => `${v * 100}%`;

/** Open the change panel and bring the picked part's controls into view: below the picture on a small screen, they would otherwise be off the page. */
export function revealPart() {
  const panel = document.getElementById("studio-change-preview") as HTMLDetailsElement | null;
  if (!panel) return;
  panel.open = true;
  panel.querySelector("[data-slot=studio-part]")?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/**
 * The clickable areas over a picture: one per part, in the order they are drawn, with the background behind them all. A pointer's way in only: they are out of the
 * tab order and hidden from a screen reader, because the row of part names in the panel does the same job and also reaches a part that lies under another.
 */
export function PictureParts({ preview, selected, onSelect }: { preview: PreviewView; selected: PartKey; onSelect: (part: PartKey) => void }) {
  if (!preview.parts?.length) return null;
  const areas: Array<{ part: PartKey; box: { x: number; y: number; w: number; h: number } }> = [{ part: "scene", box: { x: 0, y: 0, w: 1, h: 1 } }, ...preview.parts];
  return (
    <div aria-hidden="true" className="absolute inset-0" data-slot="studio-picture-parts">
      {areas.map(({ part, box }) => (
        <button
          key={part}
          type="button"
          tabIndex={-1}
          title={T.parts[part]}
          data-part={part}
          onClick={() => onSelect(part)}
          style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }}
          className={cn(
            "absolute cursor-pointer rounded-sm border-2 border-transparent outline-none",
            // two lines, light and dark, so the outline shows on any picture
            part === selected ? "border-primary ring-1 ring-background" : "hover:border-dashed hover:border-background",
          )}
        />
      ))}
    </div>
  );
}
