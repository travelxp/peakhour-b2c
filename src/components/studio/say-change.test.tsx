// @vitest-environment jsdom
/** "Say what to change" (owner approved the drawing 2026-12-28): the price before the press, the answer after it, and one Undo for all of it. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { PreviewView, TweakOp } from "@/lib/api/creative-studio";
import { typedRefusal } from "@/lib/studio-flow";
import { sayExamples } from "@/lib/studio-parts";
import type { SayChangeProps } from "./say-change";

const plan = vi.hoisted(() => ({ none: false }));
vi.mock("@/hooks/use-business-plan", () => ({ useBusinessPlan: () => ({ hasActivePlan: true }) }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/studio/studio-quote", () => ({ QuoteBlock: ({ state }: { state: string }) => <p data-quote={state} />, useStudioNoPlan: () => plan.none }));
const { TweakPanelView } = await import("./tweak-panel");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const box = { x: 0, y: 0, w: 0.5, h: 0.1 };
const preview = (over: Partial<PreviewView> = {}) =>
  ({ id: "p1", index: 0, state: "ready", headline: "Diwali sale", offer: "20% off", cta: "Shop", productId: "a", liked: false, lapsedBecause: null, wordingOptions: [{ headline: "Diwali sale", offer: "20% off" }, { headline: "Sale" }], chosenOption: 0, canUndo: true, layoutVersion: 1, wordsPosition: "top", productCrop: null, headlineBackdrop: null, parts: [{ part: "product", box, locked: false }, { part: "headline", box, locked: false, color: "#ffffff" }, { part: "offer", box, locked: false, color: "#ffd24a" }], ...over }) as PreviewView;
const palette = [{ key: "gold", name: "Gold", hex: "#FFD24A" }, { key: "red", name: "Deep red", hex: "#e63946" }];
type Say = Omit<SayChangeProps, "background" | "onUndo">;
const quoted = (over = {}) => ({ available: true, open: false, onOpen: () => {}, onCancel: () => {}, onConfirm: () => {}, onClearRefusal: () => {}, quote: { state: "quote" as const, peaks: 55, onRetry: () => {} }, left: null, pending: false, ...over });

let root: Root;
let host: HTMLDivElement;
let said: string[];
let ops: TweakOp[];
let text = "";
let last: Parameters<typeof draw> = [];
/** The box is the page's to keep: what is typed comes back in as a prop. */
const show = (...a: Parameters<typeof draw>) => ((last = a), draw(...a));
const draw = (say: Partial<Say> = {}, over: { part?: "headline" | "scene"; bg?: object } = {}) => {
  const props: Say = { available: true, quote: { state: "quote", peaks: 5, onRetry: () => {} }, examples: ["Bigger product"], disabled: false, pending: false, text, onText: (t) => ((text = t), draw(...last)), onSay: (t) => void said.push(t), onClearRefusal: () => {}, ...say };
  act(() => root.render(<TweakPanelView preview={preview()} alt="" palette={palette} products={[]} canMake pending={false} proTools={false} hidePicture background={quoted(over.bg)} wording={quoted()} part={over.part ?? "headline"} onPart={() => {}} onOp={(o) => ops.push(o)} say={props} />));
};
const input = () => host.querySelector<HTMLInputElement>("#studio-say")!;
const go = () => host.querySelector<HTMLButtonElement>("[data-slot=studio-say] button[type=submit]")!;
const button = (t: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === t);
const type = (v: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), v);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
const press = (b: HTMLElement) => act(async () => b.click());

beforeEach(() => {
  said = [];
  ops = [];
  text = "";
  plan.none = false;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("asking", () => {
  it("★the price is on the button, with the promise that every request is charged, and the words are sent once", async () => {
    show();
    expect(go().textContent).toBe("Change it · 5 Peaks");
    expect(host.textContent).toContain("Charged for each request, even if that part can't be changed.");
    expect(go().disabled).toBe(true);
    type("  make it red ");
    await press(go());
    expect(said).toEqual(["make it red"]);
  });

  it("★nothing can be sent before its price is known, without a plan, or while a change is on its way", async () => {
    for (const [say, none] of [[{ quote: { state: "loading", onRetry: () => {} } }, false], [{ quote: { state: "unavailable", onRetry: () => {} } }, false], [{ disabled: true }, false], [{}, true]] as Array<[Partial<Say>, boolean]>) {
      plan.none = none;
      show();
      type("make it red");
      show(say);
      expect(go().disabled, JSON.stringify([say, none])).toBe(true);
      await act(async () => void input().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    }
    expect(said).toEqual([]);
  });

  it("an example fills the box and sends nothing", async () => {
    show();
    await press(button("Bigger product")!);
    expect([input().value, said]).toEqual(["Bigger product", []]);
  });

  it("while it is off: coming soon, no box and no price, and clicking still works", () => {
    show({ available: false });
    expect(input()).toBeNull();
    expect(host.querySelector("[data-slot=studio-say]")!.textContent).toContain("Soon you can type a change");
    expect(host.textContent).not.toContain("5 Peaks");
    expect(button("Shorter")!.disabled).toBe(false);
  });
});

describe("the answer", () => {
  it("★lists what changed and what was left, and one Undo takes it all back", async () => {
    show({ answer: { changed: ["Offer is now Deep red", "Words moved to the bottom"], left: ["Your logo is locked, so that part was left as it is."], background: false, layoutVersion: 1 } });
    const a = host.querySelector("[data-slot=studio-say-answer]")!;
    expect([...a.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Offer is now Deep red", "Words moved to the bottom"]);
    expect(a.textContent).toContain("Your logo is locked");
    await press(button("Undo all 2")!);
    expect(ops).toEqual([{ op: "undo" }]);
  });

  it("offers no Undo when nothing changed", () => {
    show({ answer: { changed: [], left: ["It already looks like that."], background: false, layoutVersion: 1 } });
    expect(host.querySelector("[data-slot=studio-say-answer] button")).toBeNull();
  });

  it("★a background asked for by typing shows its price and waits for the press; the Background part does not show it twice", () => {
    const answer = { changed: [], left: [], background: true, layoutVersion: 1 };
    const confirms = () => [...host.querySelectorAll("button")].filter((b) => b.textContent === "Make it · 55 Peaks").length;
    show({ answer }, { bg: { open: true } });
    expect(confirms()).toBe(1);
    show({ answer }, { bg: { open: true }, part: "scene" });
    expect(confirms()).toBe(1);
    show({ answer }, { bg: { open: true, asked: "on a beach" } });
    expect(host.textContent).toContain('You asked for: "on a beach"');
    show({ answer }, { bg: { open: false } });
    expect(confirms()).toBe(0);
  });
});

describe("★the examples only ask for what this picture has, because a request is charged whatever the answer", () => {
  it("names a colour from the palette that is not the one in use", () => {
    expect(sayExamples(preview(), palette, true)).toEqual(["Make the offer deep red and move the words down", "Shorter headline, bigger product", "Put it on a beach"]);
  });
  it("leaves out a product, a shorter headline, a background and a colour that are not there", () => {
    const bare = preview({ parts: [{ part: "headline", box, locked: false, color: "#ffffff" }], wordingOptions: [{ headline: "Diwali sale" }], wordsPosition: "bottom" });
    expect(sayExamples(bare, palette, false)).toEqual(["Make the headline gold and move the words up"]);
    // their own headline, longer than both options, but the shortest option is the one picked: the api has nothing to step down to
    const own = preview({ headline: "The big Diwali sale starts today", wordingOptions: [{ headline: "Sale now" }, { headline: "Diwali sale is here" }], chosenOption: 0 });
    expect(sayExamples(own, [], false)).toEqual(["Bigger product"]);
    expect(sayExamples({ ...own, chosenOption: 1 }, [], false)).toEqual(["Shorter headline, bigger product"]);
    expect(sayExamples(bare, [{ key: "x", name: "#112233", hex: "#112233" }], false)).toEqual([]);
  });
});

it("★an answer that never came back does not claim nothing was charged; one the api refused does say so", () => {
  expect(typedRefusal(new TypeError("Failed to fetch")).text).toBe("We lost the connection, so we can't tell if that went through. Check the picture before you try again.");
  const api = (status: number, code: string, message = code) => Object.assign(Object.create(ApiError.prototype), { status, code, message }) as ApiError;
  expect(typedRefusal(api(504, "GATEWAY_TIMEOUT")).text).toContain("We lost the connection");
  for (const e of [api(502, "REQUEST_NOT_READ"), api(503, "STUDIO_BUSY"), api(502, "ACTION_NOT_PRICED"), api(503, "LOCK_UNAVAILABLE"), api(503, "CREDITS_CHECK_FAILED"), api(503, "NOT_PRICED")]) expect(typedRefusal(e)).toMatchObject({ text: e.message, action: "retry" });
  for (const e of [api(429, "RATE_LIMITED"), api(404, "NOT_FOUND")]) expect(typedRefusal(e)).toMatchObject({ text: "Something went wrong. You weren't charged.", action: "retry" });
});
