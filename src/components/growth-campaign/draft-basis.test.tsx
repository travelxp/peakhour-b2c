// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const { DraftBasisCard, storeDraftBasis, readDraftBasis, isDraftBasisClosed } = await import("./draft-basis");
const { createAgent } = await import("@ui-sdk/react/agent");

let root: Root | undefined;
let host: HTMLElement | undefined;
async function mount(el: React.ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(el); });
}
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; vi.unstubAllGlobals(); });

describe("how this draft was worked out", () => {
  it("has a named Close button an agent can find and press, which removes the stored basis", async () => {
    storeDraftBasis("p1", { split: "Split by cost per result.", budget: "About 14 days of spend.", gaps: [] }, "Hamper sold 42 units.");
    await mount(<DraftBasisCard planId="p1" draftedByPeakhour={false} />);
    expect(host!.textContent).toContain("Split by cost per result.");
    const agent = createAgent();
    const names = agent.snapshot().map((c) => String(c.label));
    expect(names).toContain("Close how this draft was worked out");
    await act(async () => { await agent.act({ steps: [{ ref: "Close how this draft was worked out", action: "press" }] }); });
    expect(host!.textContent).toBe("");
    expect(readDraftBasis("p1")).toBeNull();
    expect(isDraftBasisClosed("p1")).toBe(true);
  });
  it("can be closed on a plan Peakhour drafted for the week, which has no stored basis, and stays closed", async () => {
    await mount(<DraftBasisCard planId="w1" draftedByPeakhour />);
    expect(host!.textContent).toContain("Peakhour drafted this plan");
    const close = [...host!.querySelectorAll("button")].find((b) => b.textContent === "Close")!;
    await act(async () => { close.click(); });
    expect(host!.textContent).toBe("");
    act(() => root?.unmount());
    host!.remove();
    await mount(<DraftBasisCard planId="w1" draftedByPeakhour />);
    expect(host!.textContent).toBe("");
  });
  it("★RG-P-13 a weekly draft shows the basis the api kept with it, with nothing in this tab's storage", async () => {
    await mount(<DraftBasisCard planId="w1" draftedByPeakhour savedBasis={{ split: "Split by cost per result.", budget: "About 14 days of spend.", gaps: ["Google results"] }} />);
    expect(document.body.textContent).toContain("How this draft was worked out");
    expect(document.body.textContent).toContain("Split by cost per result.");
    expect(document.body.textContent).toContain("Not read: Google results");
  });
});
