// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Button } from "@ui-sdk/react/button";
import { installDomStubs } from "./__tests__/dom";

const registered = new Map<string, { execute: (input: unknown) => Promise<unknown> }>();
const signals: AbortSignal[] = [];
beforeAll(() => {
  installDomStubs();
  (document as unknown as { modelContext: unknown }).modelContext = {
    registerTool: (t: { name: string; execute: (i: unknown) => Promise<unknown> }, o?: { signal?: AbortSignal }) => { registered.set(t.name, t); if (o?.signal) signals.push(o.signal); return Promise.resolve(); },
  };
});

const { PageAgentHost } = await import("./page-agent-host");
const { pendingConfirms, answer, resetConfirms } = await import("@/lib/page-agent-confirm");

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { signals.length = 0; resetConfirms(); act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; registered.clear(); });

const pressed = vi.fn();
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
async function mount() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<><Button data-agent-confirm="Sends the campaign to 120 shoppers" onClick={pressed}>Send campaign</Button><Button data-agent-confirm="Sends this reply: &quot;Hello…&quot;" data-agent-detail="Hello, the whole of the draft goes here, to the very last word." onClick={pressed}>Send reply</Button><Button data-agent-free="" onClick={() => pressed("plain")}>Open report</Button><Button onClick={() => pressed("unmarked")}>Run report</Button><PageAgentHost /></>); });
  // the host loads the bridge after mount
  for (let i = 0; i < 40 && registered.size < 3; i++) await tick();
}

describe("the page agent host", () => {
  it("starts the bridge after mount and offers snapshot, act and query to a browser agent", async () => {
    await mount();
    expect([...registered.keys()].sort()).toEqual(["act", "query", "snapshot"]);
  });

  it("a browser agent's step that needs a person asks the person once, here, and runs only when they allow it", async () => {
    await mount();
    const run = registered.get("act")!.execute({ steps: [{ ref: "Send campaign", action: "press" }] });
    await tick();
    expect(pendingConfirms()).toHaveLength(1);
    expect(pendingConfirms()[0]!.sentence).toBe("Sends the campaign to 120 shoppers");
    expect(document.body.textContent).toContain("Sends the campaign to 120 shoppers");
    expect(pressed).not.toHaveBeenCalled();
    await act(async () => { answer(pendingConfirms()[0]!.id, false); });
    await run;
    expect(pressed).not.toHaveBeenCalled();

    const again = registered.get("act")!.execute({ steps: [{ ref: "Send campaign", action: "press" }] });
    await tick();
    await act(async () => { answer(pendingConfirms()[0]!.id, true); });
    await again;
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("shows the person the whole draft, though the sentence the model sees quotes only the start", async () => {
    await mount();
    const run = registered.get("act")!.execute({ steps: [{ ref: "Send reply", action: "press" }] });
    await tick();
    expect(document.querySelector("[data-slot=page-agent-confirm-detail]")?.textContent).toBe("Hello, the whole of the draft goes here, to the very last word.");
    await act(async () => { answer(pendingConfirms()[0]!.id, false); await run; });
  });

  it("a button with no mark at all asks the person, and is not pressed until they allow it", async () => {
    await mount();
    pressed.mockClear();
    const run = registered.get("act")!.execute({ steps: [{ ref: "Run report", action: "press" }] });
    await tick();
    expect(pendingConfirms()).toHaveLength(1);
    expect(pressed).not.toHaveBeenCalled();
    await act(async () => { answer(pendingConfirms()[0]!.id, false); await run; });
    expect(pressed).not.toHaveBeenCalled();
  });

  it("a button marked data-agent-free runs without asking", async () => {
    await mount();
    pressed.mockClear();
    await act(async () => { await registered.get("act")!.execute({ steps: [{ ref: "Open report", action: "press" }] }); });
    expect(pressed).toHaveBeenCalledWith("plain");
    expect(pendingConfirms()).toHaveLength(0);
  });

  it("removes its registration when it goes", async () => {
    await mount();
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((x) => !x.aborted)).toBe(true);
    await act(async () => root!.unmount());
    expect(signals.every((x) => x.aborted)).toBe(true);
  });
});
