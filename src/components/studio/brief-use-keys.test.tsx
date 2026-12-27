// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const { BriefView } = await import("./brief-view");
import type { BriefViewProps } from "./brief-view";

/** MAKE3 round 3: "Where will you use it?" is a radio group like Make's start choice: arrows move the focus AND pick, with wrap. */
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const props = (onUse: (u: string) => void, use: string | null): BriefViewProps =>
  ({
    status: "ready",
    kind: "image",
    products: [],
    line: "",
    scene: "",
    linePlaceholder: "",
    language: "en",
    format: "feed",
    count: 4,
    noAiPeople: false,
    platform: null,
    platforms: { state: "ready", choices: [] },
    proTools: false,
    previews: "on",
    block: null,
    quote: { state: "unknown", onRetry: () => {} },
    scratch: { use, onUse, reference: null, pickReference: () => null, onClearReference: () => {}, referenceState: "on" },
  }) as unknown as BriefViewProps;

const radios = () => [...host.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="Where will you use it?"] [role="radio"]')];
const key = (el: HTMLElement, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));

describe("the use radio group", () => {
  it("ArrowRight / ArrowDown pick the next, ArrowLeft / ArrowUp the previous, both wrapping, and the focus follows", () => {
    const onUse = vi.fn();
    act(() => root.render(<BriefView {...props(onUse, "drive")} />));
    const r = radios();
    expect(r).toHaveLength(3);
    key(r[0]!, "ArrowRight");
    expect(onUse).toHaveBeenLastCalledWith("post");
    expect(document.activeElement).toBe(r[1]);
    key(r[2]!, "ArrowDown");
    expect(onUse).toHaveBeenLastCalledWith("drive");
    key(r[0]!, "ArrowLeft");
    expect(onUse).toHaveBeenLastCalledWith("ad");
    key(r[1]!, "ArrowUp");
    expect(onUse).toHaveBeenLastCalledWith("drive");
  });
  it("one tab stop: the picked one, or the first while none is", () => {
    act(() => root.render(<BriefView {...props(vi.fn(), "ad")} />));
    expect(radios().map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    act(() => root.render(<BriefView {...props(vi.fn(), null)} />));
    expect(radios().map((b) => b.tabIndex)).toEqual([0, -1, -1]);
  });
});
