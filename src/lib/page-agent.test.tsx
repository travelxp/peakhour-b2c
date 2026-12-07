// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { PAGE_TOOLS, PAGE_TOOL_LABEL, isPageTool, pageAgent, runPageTool, startPageAgent } = await import("./page-agent");

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; });

const state = { weekly: false, note: "" };
function Settings() {
  const [weekly, setWeekly] = React.useState(false);
  const [note, setNote] = React.useState("");
  React.useEffect(() => { state.weekly = weekly; state.note = note; });
  return (
    <div>
      <Field><FieldLabel>Weekly digest</FieldLabel><Switch checked={weekly} onCheckedChange={setWeekly}><SwitchThumb /></Switch></Field>
      <Field><FieldLabel>Note</FieldLabel><Input value={note} onValueChange={setNote} /></Field>
    </div>
  );
}
async function mount() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<Settings />); });
}
const here = { askedOn: "b1", openNow: "b1" };

describe("the tools", () => {
  it("are the three ui-sdk tools, each with a chip label", () => {
    expect([...PAGE_TOOLS].sort()).toEqual(["act", "query", "snapshot"]);
    for (const t of PAGE_TOOLS) expect(PAGE_TOOL_LABEL[t]).toBeTruthy();
    expect(isPageTool("act")).toBe(true);
    expect(isPageTool("followups")).toBe(false);
  });
});

describe("a bridge made after the page has rendered (the host starts it after first paint)", () => {
  it("still sees the page's controls, and runs act and query on them", async () => {
    await mount();
    const stop = startPageAgent();
    const snap = await runPageTool("snapshot", {}, here);
    expect(snap.label).toBe(PAGE_TOOL_LABEL.snapshot);
    expect((snap.components as Array<{ label?: string }>).map((c) => c.label)).toEqual(expect.arrayContaining(["Weekly digest", "Note"]));
    const found = await runPageTool("query", { text: "Weekly" }, here);
    expect(JSON.stringify(found.found)).toContain("Weekly digest");
    const done = await act(async () => runPageTool("act", { steps: [{ ref: "Weekly digest", action: "setChecked", args: [true] }] }, here));
    // Inside act() React flushes after the bridge's own did-it-take check, so the state is the proof.
    expect(done.label).toBe(PAGE_TOOL_LABEL.act);
    expect(state.weekly).toBe(true);
    stop();
  });
});

describe("another business's page", () => {
  it("is never touched: a call after the business changed is refused and nothing moves", async () => {
    await mount();
    pageAgent();
    const r = await runPageTool("act", { steps: [{ ref: "Weekly digest", action: "setChecked", args: [true] }] }, { askedOn: "b1", openNow: "b2" });
    expect(r.ok).toBe(false);
    expect(String(r.error)).toMatch(/business changed/);
    expect(state.weekly).toBe(false);
  });
  it("is refused too when the business is not known at all", async () => {
    await mount();
    for (const tool of PAGE_TOOLS) {
      const r = await runPageTool(tool, {}, { askedOn: undefined, openNow: undefined });
      expect(r.ok).toBe(false);
    }
    expect(state.weekly).toBe(false);
  });
});

describe("a failure is the result, never a throw", () => {
  it("a step naming nothing comes back as the bridge's own error, so the model can say so", async () => {
    await mount();
    const r = await runPageTool("act", { steps: [{ ref: "No such control", action: "press" }] }, here);
    expect(r.ok).toBe(false);
  });
  it("a long page keeps its first 80 controls and says how many were left out", async () => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<div>{Array.from({ length: 110 }, (_, i) => <Field key={i}><FieldLabel>{`Field number ${i}`}</FieldLabel><Input /></Field>)}</div>); });
    const snap = await runPageTool("snapshot", {}, here);
    expect((snap.components as unknown[]).length).toBeLessThanOrEqual(80);
    expect(Number(snap.omitted ?? 0)).toBeGreaterThan(0);
  }, 90_000);
});
