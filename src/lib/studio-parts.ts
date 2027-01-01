/** The parts of a preview that can be picked, by clicking the picture or by name (layer editing; owner approved the drawing 2026-12-28). */
import type { PicturePart, PreviewView, Swatch } from "@/lib/api/creative-studio";

export type PartKey = PicturePart["part"] | "scene";

/** The order of the names under "Choose a part": the words first, what is locked last. */
const ORDER: PartKey[] = ["headline", "offer", "cta", "product", "scene", "logo", "legal"];

/** The parts this picture has. An api that predates `parts` still gets the names, from the fields it does send; only clicking the picture waits for it. */
export function partKeys(p: PreviewView): PartKey[] {
  const has = new Set<PartKey>(
    p.parts?.length ? p.parts.map((x) => x.part) : [...(p.headline ? ["headline" as const] : []), ...(p.offer ? ["offer" as const] : []), ...(p.cta ? ["cta" as const] : []), ...(p.productId || p.productCrop ? ["product" as const] : [])],
  );
  has.add("scene");
  return ORDER.filter((k) => has.has(k));
}

/** The part shown: the one picked while this picture has it, else its first. */
export const shownPart = (p: PreviewView, picked: PartKey | null): PartKey => {
  const keys = partKeys(p);
  return picked && keys.includes(picked) ? picked : keys[0]!;
};

export const partOf = (p: PreviewView, key: PartKey): PicturePart | undefined => p.parts?.find((x) => x.part === key);

/** The swatch a layer is drawn in, or undefined for a colour that is not in the list (the brand kit changed since). */
export const swatchOf = (palette: Swatch[], hex: string | undefined): string | undefined => (hex ? palette.find((s) => s.hex.toLowerCase() === hex.toLowerCase())?.key : undefined);

/** How much of the words' own area may lie over the product before the panel says so: a touch at the edge is not worth a warning. */
const OVER = 0.1;

/** Do the headline or the offer sit over the product? */
export function wordsOverProduct(p: PreviewView): boolean {
  const product = partOf(p, "product")?.box;
  if (!product) return false;
  return (["headline", "offer"] as const).some((k) => {
    const b = partOf(p, k)?.box;
    if (!b || b.w * b.h === 0) return false;
    const w = Math.min(b.x + b.w, product.x + product.w) - Math.max(b.x, product.x);
    const h = Math.min(b.y + b.h, product.y + product.h) - Math.max(b.y, product.y);
    return w > 0 && h > 0 && (w * h) / (b.w * b.h) > OVER;
  });
}

/** Requests that fit THIS picture, for "Say what to change". Every request is charged, so none of them may ask for something the picture or the palette does not have. */
export function sayExamples(p: PreviewView, palette: Swatch[], background: boolean): string[] {
  const has = partKeys(p);
  const words = has.includes("offer") ? "offer" : has.includes("headline") ? "headline" : null;
  const now = words && partOf(p, words)?.color;
  const colour = palette.find((s) => s.hex.toLowerCase() !== now?.toLowerCase() && !s.name.startsWith("#"));
  const move = p.wordsPosition === "bottom" ? "up" : "down";
  const length = (t: string) => Array.from(t).length;
  // The api's own rule for "shorter": it steps from the headline shown when that is one of the options, else from the option last picked.
  const headlines = p.wordingOptions.map((o) => o.headline);
  const from = p.headline && headlines.includes(p.headline) ? p.headline : headlines[p.chosenOption ?? -1];
  const shorter = from !== undefined && headlines.some((o) => length(o) < length(from));
  const second = [...(shorter ? ["shorter headline"] : []), ...(has.includes("product") ? ["bigger product"] : [])].join(", ");
  return [
    ...(words && colour ? [`Make the ${words} ${colour.name.toLowerCase()} and move the words ${move}`] : []),
    ...(second ? [second[0]!.toUpperCase() + second.slice(1)] : []),
    ...(background ? ["Put it on a beach"] : []),
  ];
}
