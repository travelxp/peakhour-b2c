// @vitest-environment jsdom
/** Click a part of the picture, or its name, and only that part's controls show (owner approved the drawing 2026-12-28). The part shapes are the api's (`studio/parts.ts`). */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewImage } from "./preview-card";
import { PictureParts, revealPart } from "./picture-parts";
import type { PicturePart, PreviewView, TweakOp } from "@/lib/api/creative-studio";
import { partKeys, shownPart, wordsOverProduct, type PartKey } from "@/lib/studio-parts";

vi.mock("@/hooks/use-business-plan", () => ({ useBusinessPlan: () => ({ hasActivePlan: true }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/studio/studio-quote", () => ({ QuoteBlock: () => null, useStudioNoPlan: () => false }));
const { TweakPanelView } = await import("./tweak-panel");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const PARTS: PicturePart[] = [
  { part: "product", box: box(0.27, 0.46, 0.46, 0.37), locked: false },
  { part: "headline", box: box(0.06, 0.04, 0.6, 0.15), locked: false, color: "#ffffff" },
  { part: "offer", box: box(0.06, 0.29, 0.4, 0.05), locked: false, color: "#ffd24a" },
  { part: "cta", box: box(0.1, 0.84, 0.3, 0.07), locked: false, color: "#ffffff", plateColor: "#e63946" },
  { part: "logo", box: box(0.78, 0.88, 0.17, 0.08), locked: true },
];
const preview = (over: Partial<PreviewView> = {}) =>
  ({ id: "p1", index: 0, state: "ready", imageUrl: "https://x/p.png", thumbUrl: null, width: 768, height: 960, headline: "Diwali sale", offer: "20% off", cta: "Shop", productId: "a", productTitle: "Saree", layoutVersion: 2, liked: false, lapsedBecause: null, wordingOptions: [], chosenOption: 0, canUndo: false, productCrop: PARTS[0]!.box, headlineBackdrop: null, parts: PARTS, wordsPosition: "top", ...over }) as PreviewView;
const q = { available: true, open: false, onOpen: () => {}, onCancel: () => {}, onConfirm: () => {}, onClearRefusal: () => {}, quote: { state: "loading" as const, onRetry: () => {} }, left: null, pending: false };
const palette = [{ key: "white", name: "White", hex: "#FFFFFF" }, { key: "gold", name: "Gold", hex: "#ffd24a" }, { key: "red", name: "Deep red", hex: "#e63946" }];

let root: Root;
let host: HTMLDivElement;
let ops: TweakOp[];
function Both({ p }: { p: PreviewView }) {
  const [part, setPart] = useState<PartKey | null>(null);
  const now = shownPart(p, part);
  return (
    <>
      <PreviewImage preview={p} alt="Preview 1"><PictureParts preview={p} selected={now} onSelect={setPart} /></PreviewImage>
      <TweakPanelView preview={p} alt="" palette={palette} products={[]} canMake pending={false} proTools={false} hidePicture background={q} wording={q} part={now} onPart={setPart} onOp={(o) => ops.push(o)} />
    </>
  );
}
const show = (p = preview()) => act(() => root.render(<Both p={p} />));
const area = (part: string) => host.querySelector<HTMLButtonElement>(`[data-slot=studio-picture-parts] [data-part=${part}]`)!;
const named = (text: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === text)!;
const click = (b: HTMLElement) => act(() => b.click());
/** What a person sees: the fields of the other parts are kept, hidden. */
const seen = () => {
  const c = panel().cloneNode(true) as HTMLElement;
  c.querySelectorAll("[hidden]").forEach((e) => e.remove());
  return c.textContent!;
};
const panel = () => host.querySelector<HTMLElement>("[data-slot=studio-part]")!;

beforeEach(() => { ops = []; host = document.body.appendChild(document.createElement("div")); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("clicking a part of the picture", () => {
  it("★shows only that part's controls, and the names row says the same part", () => {
    show();
    expect(panel().dataset.part).toBe("headline");
    for (const [part, name, has, hasNot] of [
      ["cta", "Button", "Button colour", "Bigger"],
      ["product", "Product", "Bigger", "Button colour"],
      ["scene", "Background", "Try another background", "Bigger"],
      ["logo", "Logo", "Your logo is locked", "Colour"],
      ["offer", "Offer", "Offer words", "Headline words"],
    ] as const) {
      click(area(part));
      expect(panel().dataset.part).toBe(part);
      expect(seen()).toContain(has);
      expect(seen()).not.toContain(hasNot);
      expect(named(name).getAttribute("aria-pressed")).toBe("true");
      expect(area(part).className).toContain("border-primary");
    }
  });

  it("★each area lies where the part was drawn, the background under them all; the names are the keyboard's way in", () => {
    show();
    expect(area("cta").style.cssText).toBe("left: 10%; top: 84%; width: 30%; height: 7.000000000000001%;");
    expect([...host.querySelectorAll<HTMLElement>("[data-slot=studio-picture-parts] button")].map((b) => b.dataset.part)).toEqual(["scene", "product", "headline", "offer", "cta", "logo"]);
    expect([...host.querySelectorAll<HTMLElement>("[data-slot=studio-picture-parts] button")].every((b) => b.tabIndex === -1)).toBe(true);
    click(named("Product"));
    expect(panel().dataset.part).toBe("product");
  });

  it("★a colour is the picked part's alone, and the one in use is shown", () => {
    show();
    expect(panel().querySelector("[aria-checked=true]")!.textContent).toBe("White");
    click(area("cta"));
    expect([...panel().querySelectorAll("[aria-checked=true]")].map((b) => b.textContent)).toEqual(["Deep red", "White"]);
    click(panel().querySelectorAll<HTMLButtonElement>("[aria-label='Button colour'] button")[1]!);
    click(panel().querySelectorAll<HTMLButtonElement>("[aria-label='Word colour'] button")[1]!);
    expect(ops).toEqual([{ op: "colour.set", role: "plate", paletteKey: "gold" }, { op: "colour.set", role: "cta", paletteKey: "gold" }]);
  });

  it("★says when the words sit over the product, and one press moves them back up", () => {
    show();
    expect(host.textContent).not.toContain("sit over your product");
    show(preview({ wordsPosition: "middle", parts: PARTS.map((x) => (x.part === "headline" ? { ...x, box: box(0.06, 0.5, 0.6, 0.15) } : x)) }));
    expect(host.textContent).toContain("sit over your product");
    click(named("Move them to the top · free"));
    expect(ops).toEqual([{ op: "position.set", position: "top" }]);
  });

  it("★words typed but not used yet survive a click on another part, and a change to something else", () => {
    show();
    const field = () => host.querySelector<HTMLInputElement>("#studio-tweak-headline")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), "A new headline");
      field().dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(area("product"));
    expect(seen()).not.toContain("Headline words");
    show(preview({ layoutVersion: 3 }));
    click(area("headline"));
    expect(field().value).toBe("A new headline");
    show(preview({ layoutVersion: 4, headline: "Another" }));
    expect(field().value).toBe("Another");
  });

  it("a picture with no product says it is one picture, and offers no product part", () => {
    const p = preview({ productId: null, productCrop: null, parts: PARTS.slice(1) });
    show(p);
    expect(partKeys(p)).toEqual(["headline", "offer", "cta", "scene", "logo"]);
    click(area("scene"));
    expect(panel().textContent).toContain("everything drawn here is one picture");
    expect(panel().textContent).toContain("behind your words");
  });

  it("★an api that predates the parts still gets every control by name, with nothing to click on the picture", () => {
    const p = preview({ parts: undefined, wordsPosition: undefined });
    show(p);
    expect(host.querySelector("[data-slot=studio-picture-parts]")).toBeNull();
    expect(partKeys(p)).toEqual(["headline", "offer", "cta", "product", "scene"]);
    click(named("Button"));
    expect(panel().textContent).toContain("Button words");
    expect(wordsOverProduct(p)).toBe(false);
  });

  it("nothing covers Try again when the picture did not load", () => {
    show();
    for (let i = 0; i < 2; i++) act(() => { host.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("[data-slot=studio-picture-parts]")).toBeNull();
  });

  it("says the heart comes off with a change, then that it did", () => {
    show(preview({ liked: true, state: "shortlisted" }));
    expect(host.textContent).toContain("Any change takes the heart off");
    show(preview({ lapsedBecause: "colour" }));
    expect(host.textContent).toContain("the heart is off");
  });
});

describe("bringing the picked part's controls into view", () => {
  it("★opens a closed panel and scrolls to the part's own controls, not to the whole panel", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const seenBy: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () { seenBy.push(this); };
    try {
      host.innerHTML = '<details id="studio-change-preview"><div data-slot="studio-part"></div></details>';
      revealPart();
      expect(host.querySelector("details")!.open).toBe(true);
      expect(seenBy).toEqual([panel()]);
    } finally {
      Element.prototype.scrollIntoView = before;
      vi.unstubAllGlobals();
    }
  });
});
