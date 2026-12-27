// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Button } from "@ui-sdk/react/button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { answer, pendingConfirms } = await import("@/lib/page-agent-confirm");
const { maskPeople, PAGE_TOOLS, PAGE_TOOL_LABEL, isPageTool, pageAgent, runPageTool, startPageAgent } = await import("./page-agent");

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
    expect((snap.components as { component: string }[]).filter((c) => c.component !== "more" && c.component !== "closed").length).toBeLessThanOrEqual(80);
    expect(Number(snap.omitted ?? 0)).toBeGreaterThan(0);
    // The bridge's own "more" / "closed" sentinel is kept after the slice.
    const raw = pageAgent().snapshot() as unknown as { component: string }[];
    const sentinel = raw.filter((c) => c.component === "more" || c.component === "closed");
    const got = (snap.components as { component: string }[]).filter((c) => c.component === "more" || c.component === "closed");
    expect(got).toHaveLength(sentinel.length);
  }, 90_000);
});

describe("what the model may read about people", () => {
  it("masks phones and emails everywhere, and withholds row text and prose on an inbox route", () => {
    const rows = [{ ref: "r1", component: "row", label: "Thread", row: "Lakshmi R. 919812345678 lakshmi@x.com", text: ["Lakshmi R. asked about 919812345678"] }];
    const anywhere = maskPeople(rows, "/dashboard/website") as { row: string; text: string[] }[];
    expect(anywhere[0].row).not.toContain("919812345678");
    expect(anywhere[0].row).not.toContain("lakshmi@x.com");
    expect(anywhere[0].row).toContain("Lakshmi");
    const inbox = maskPeople(rows, "/dashboard/inbox") as { row?: string; text: string[] }[];
    expect(inbox[0].row).toBeUndefined();
    expect(JSON.stringify(inbox)).not.toContain("Lakshmi");
    expect(JSON.stringify(inbox)).not.toContain("919812345678");
  });
});

describe("masking", () => {
  it("leaves dates alone and still masks a phone beside one", () => {
    const out = maskPeople([{ ref: "r", component: "row", label: "Orders", row: "On 2026-12-07 and 07/12/2026 call +91 98123 45678" }], "/dashboard/website") as { row: string }[];
    expect(out[0].row).toContain("2026-12-07");
    expect(out[0].row).toContain("07/12/2026");
    expect(out[0].row).not.toContain("98123 45678");
  });
  it("covers the reviews, requests, team and content routes", () => {
    for (const path of ["/dashboard/presence/reviews", "/dashboard/presence/requests", "/dashboard/settings/team", "/dashboard/content/x"]) {
      const out = maskPeople([{ ref: "r", component: "row", label: "L", row: "Asha K. wrote" }], path) as { row?: string }[];
      expect(out[0].row, path).toBeUndefined();
    }
  });
  it("an act's report is masked too: what appeared, the values and the error text", async () => {
    await mount();
    const r = await runPageTool("act", { steps: [{ ref: "No such 919812345678 control", action: "press" }] }, here);
    expect(JSON.stringify(r)).not.toContain("919812345678");
  });
});

describe("phone masking", () => {
  const row = (t: string) => (maskPeople([{ ref: "r", component: "row", label: "L", row: t }], "/dashboard/website") as { row: string }[])[0].row;
  it.each(["98.12.345678", "06.12.34.56.78", "9876-5-43210", "+91 98123 45678", "(98123) 45678"])("masks %s", (n) => {
    const out = row(`call ${n} now`);
    expect(out).not.toContain(n);
    expect(out).toContain("•");
  });
  it("leaves lists of numbers and amounts alone", () => {
    for (const t of ["Prices 499 999 1299 2499", "Sessions 1200 1350 980 1100", "budget 5000.00 - 25000.00", "ids 123456 7890"]) expect(row(t)).toBe(t);
  });
  it("still masks a phone beside an amount", () => {
    const out = row("5000.00 - 25000.00 then 98123 45678");
    expect(out).toContain("5000.00 - 25000.00");
    expect(out).not.toContain("98123 45678");
  });
  it("leaves numbers under 10 digits, strict dates and a string of digits like 10000000 alone", () => {
    for (const t of ["10000000", "budget 5000", "2026-12-07", "07/12/2026", "order 1234567"]) expect(row(t)).toBe(t);
  });
});

describe("errors on a page of customers", () => {
  it("never carry the bridge's message, which lists their names", async () => {
    window.history.pushState({}, "", "/dashboard/inbox");
    try {
      host = document.createElement("div");
      document.body.append(host);
      root = createRoot(host);
      await act(async () => { root!.render(<div><Field><FieldLabel>Reply to Asha Krishnan</FieldLabel><Input /></Field><Field><FieldLabel>Reply to Priya Nair</FieldLabel><Input /></Field></div>); });
      const r = await runPageTool("act", { steps: [{ ref: "Reply to Nobody", action: "setValue", args: ["x"] }] }, here);
      const text = JSON.stringify(r);
      expect(r.ok).toBe(false);
      expect(text).not.toContain("Asha");
      expect(text).not.toContain("Priya");
      expect(text).toContain("No matching control on this page");
      expect(text).toContain("Reply to Nobody");
    } finally {
      window.history.pushState({}, "", "/");
    }
  });
  it("still tell the model the person said no, which names nothing", async () => {
    window.history.pushState({}, "", "/dashboard/inbox");
    try {
      host = document.createElement("div");
      document.body.append(host);
      root = createRoot(host);
      await act(async () => { root!.render(<Button data-agent-confirm="Sends this reply" onClick={() => undefined}>Send reply</Button>); });
      const run = runPageTool("act", { steps: [{ ref: "Send reply", action: "press" }] }, here);
      for (let i = 0; i < 40 && pendingConfirms().length === 0; i++) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
      answer(pendingConfirms()[0]!.id, false);
      const r = await run;
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).toMatch(/said no/);
      expect(JSON.stringify(r)).not.toContain("No matching control");
    } finally {
      window.history.pushState({}, "", "/");
    }
  });
  it("withholds the labels of what left the page and what changed", () => {
    const out = maskPeople({ gone: [{ ref: "c1", label: "Reply to Asha" }], changes: [{ ref: "c2", label: "Reply to Priya", to: "x" }] }, "/dashboard/inbox") as { gone: Array<{ label?: string }>; changes: Array<{ label?: string }> };
    expect(JSON.stringify(out)).not.toMatch(/Asha|Priya/);
  });
  it("still say what went wrong elsewhere", async () => {
    await mount();
    const r = await runPageTool("act", { steps: [{ ref: "No such control", action: "press" }] }, here);
    expect(JSON.stringify(r)).not.toContain("No matching control on this page");
  });
});
