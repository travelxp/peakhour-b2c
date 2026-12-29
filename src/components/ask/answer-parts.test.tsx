// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { installDomStubs, mount, click, byName, settle, type Mounted } from "./__tests__/dom";

const h = vi.hoisted(() => ({ role: "admin" as string | null, get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), plan: null as unknown, send: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: h.role ? [{ _id: "o1", role: h.role }] : [], business: { _id: "b1" } }) }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  }
  return { api: { get: h.get, post: h.post, put: h.put, patch: h.patch, delete: vi.fn() }, ApiError, newActionKey: () => ({}), API_BASE_URL: "https://api.test" };
});
vi.mock("@/hooks/use-product-search", () => ({ useProductNames: () => ({ names: { p1: "Diwali hamper" }, loading: false, failed: false, retry: () => {} }), rememberChosen: () => {}, useProductSearch: () => ({}), useProductChoices: () => [], useProductStore: () => ({ ready: true, failed: false }) }));
vi.mock("@/hooks/use-audience-library", () => ({ useAudienceSets: () => ({ data: { sets: [] }, isError: false }) }));

const { AnswerParts } = await import("./answer-parts");
const { readUiParts, answeredParts } = await import("@/lib/api/ask-parts");
const { createAgent } = await import("@ui-sdk/react/agent");
const { ApiError } = await import("@/lib/api");
const { draftPlan } = await import("@/lib/api/campaign-plan");

type Env = Parameters<typeof AnswerParts>[0]["env"];
const PLAN_ID = "a".repeat(24);
const plan = draftPlan({ goal: "orders", text: "Sell hampers" }, { id: PLAN_ID, now: new Date("2026-12-05T09:00:00Z"), currency: "INR", connections: { meta: "connected" }, endDate: "2026-12-20" });
const ROW = { key: "frequency_cap", group: "Ad set", label: "Frequency cap", type: "number", default: null, startText: "No cap", availability: "editable", flags: [], editableLive: false, bounds: { min: 1, max: 20, integer: true } };

const ui = (...parts: unknown[]) => readUiParts("call_ui", { parts });
const CHOICE = { type: "choice", title: "Which business?", options: [{ value: "a", label: "Table Story" }, { value: "b", label: "Walk Club" }], submitLabel: "Use this business" };
const MANY = { type: "choice", title: "Which campaign?", options: Array.from({ length: 8 }, (_, i) => ({ value: `c${i}`, label: `Campaign ${i}` })), submitLabel: "Use this campaign" };
const SEVERAL = { type: "choice", title: "Which channels?", multiple: true, options: [{ value: "meta", label: "Instagram" }, { value: "google", label: "Google" }], submitLabel: "Use these channels" };
const FORM = { type: "form", title: "A few details", submitLabel: "Draft the plan", fields: [{ name: "budget", label: "Budget", kind: "number", required: true }, { name: "note", label: "Note", kind: "text" }, { name: "rush", label: "Rush it", kind: "switch" }] };
const TABLE = { type: "table", title: "Orders by channel", columns: [{ key: "ch", label: "Channel" }, { key: "n", label: "Orders", align: "end", sortable: true }], tabs: [{ label: "7 days", rows: [{ ch: "Instagram", n: 3 }, { ch: "Google", n: 9 }] }, { label: "28 days", rows: [{ ch: "Instagram", n: 30 }] }], source: { label: "Orders", href: "/dashboard/commerce" } };
const EDITOR = { type: "setting_editor", planId: PLAN_ID, planName: "Diwali", currency: "INR", channel: "meta", row: ROW, value: 3, canEdit: true };

let m: Mounted;
let sent: Array<{ text: string; meta: unknown; key: string }>;
let answered: string[];
const env = (over: Partial<Env> = {}): Env => ({ ordinal: 3, busy: false, onSend: (text, meta, key) => sent.push({ text, meta, key }), onAnswered: (k) => answered.push(k), ...over });
const draw = (parts: ReturnType<typeof ui>, over: Partial<Env> = {}, said = new Map<string, string>()) => <AnswerParts parts={parts} answered={said} env={env(over)} />;

beforeAll(installDomStubs);
beforeEach(() => {
  sent = [];
  answered = [];
  h.role = "admin";
  h.get.mockReset().mockImplementation(async (path: string) => (path.startsWith("/v1/growth/plans/") ? { plan } : { status: "running", progress: 40 }));
  h.post.mockReset().mockResolvedValue({});
  h.patch.mockReset().mockImplementation(async () => ({ plan }));
  h.put.mockReset().mockImplementation(async (_p: string, body: unknown) => ({ plan: { ...plan, ...(body as object) } }));
});
afterEach(() => m?.unmount());

const agent = (allow?: (step: { confirm?: string }) => boolean) => createAgent({ allow: allow ?? ((step: { confirm?: string }) => !step.confirm) });

describe("choice", () => {
  it("up to six options is a radio group; the pick is sent as the reply, with its structured answer", async () => {
    m = await mount(draw(ui(CHOICE)));
    expect(m.container.querySelectorAll('[role="radio"]')).toHaveLength(2);
    const send = byName("Use this business") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await click([...m.container.querySelectorAll<HTMLElement>("label")].find((l) => l.textContent === "Walk Club")!.querySelector('[role="radio"]'));
    await click(byName("Use this business"));
    expect(sent).toEqual([{ text: "Walk Club [b] (answer to: Which business?)", meta: { answer: { key: "call_ui.0", kind: "choice", value: "b" } }, key: "call_ui.0" }]);
  });

  it("several options allowed is a checkbox list that sends every pick", async () => {
    m = await mount(draw(ui(SEVERAL)));
    const boxes = [...m.container.querySelectorAll<HTMLElement>('[role="checkbox"]')];
    expect(boxes).toHaveLength(2);
    await click(boxes[0]!);
    await click(boxes[1]!);
    await click(byName("Use these channels"));
    expect(sent[0]).toMatchObject({ text: "Instagram [meta], Google [google] (answer to: Which channels?)", meta: { answer: { value: ["meta", "google"] } } });
  });

  it("more than six options is a select, named for the question and the answer", async () => {
    m = await mount(draw(ui(MANY)));
    expect(m.container.querySelector('[role="radio"]')).toBeNull();
    const snap = agent().snapshot().filter((e) => !e.offPage);
    expect(snap.map((e) => e.label)).toEqual(expect.arrayContaining(["Which campaign? · answer 3"]));
  });

  it("is disabled while the thread is busy (the reply would queue behind the answer)", async () => {
    m = await mount(draw(ui(CHOICE), { busy: true }));
    expect((byName("Use this business") as HTMLButtonElement).disabled).toBe(true);
  });

  it("an agent finds the question by name, picks, and the send is a confirm step that needs a person", async () => {
    m = await mount(draw(ui(CHOICE)));
    const a = agent((step: { confirm?: string }) => !step.confirm);
    const snap = a.snapshot().filter((e) => !e.offPage && e.component !== "more");
    for (const e of snap) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
    expect(snap.map((e) => e.label)).toContain("Which business? · answer 3");
    const pick = await a.act({ steps: [{ ref: "Which business? · answer 3", action: "setValue", args: ["b"] }] });
    expect(pick.ok, pick.error?.message).toBe(true);
    const press = { steps: [{ ref: "Use this business · Which business? · answer 3", action: "press" as const }] };
    expect((await a.act(press)).ok).toBe(false);
    expect(sent).toHaveLength(0);
    let approve = false;
    const b = createAgent({ allow: (step: { confirm?: string }) => !step.confirm || approve });
    approve = true;
    const done = await b.act(press);
    await settle();
    expect(done.ok, done.error?.message).toBe(true);
    expect(sent).toHaveLength(1);
  });
});

describe("form", () => {
  it("will not send until the required field has a value, then sends the details in words", async () => {
    m = await mount(draw(ui(FORM)));
    await click(byName("Draft the plan"));
    expect(sent).toHaveLength(0);
    expect(m.container.textContent).toContain("Still needed: Budget");
    const budget = m.container.querySelector<HTMLInputElement>("input[inputmode], input[type=text]")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(budget, "30000");
      budget.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
    await click(byName("Draft the plan"));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain("Budget: 30000");
    expect(sent[0]!.text).toContain("(answer to: A few details)");
    expect(sent[0]!.meta).toMatchObject({ answer: { key: "call_ui.0", kind: "form" } });
  });

  it("an agent fills every field by name and the submit is a confirm step", async () => {
    m = await mount(draw(ui(FORM)));
    const a = agent();
    const labels = a.snapshot().filter((e) => !e.offPage).map((e) => e.label);
    for (const want of ["Budget · A few details · answer 3", "Note (optional) · A few details · answer 3", "Rush it · A few details · answer 3"]) expect(labels, want).toContain(want);
    const r = await a.act({ steps: [{ ref: "Budget · A few details · answer 3", action: "setValue", args: [5000] }, { ref: "Rush it · A few details · answer 3", action: "setChecked", args: [true] }] });
    expect(r.ok, r.error?.message).toBe(true);
    expect((await a.act({ steps: [{ ref: "Draft the plan · A few details · answer 3", action: "press" }] })).ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("the submit button says what happens next and carries the confirm", async () => {
    m = await mount(draw(ui(FORM)));
    const b = byName("Draft the plan") as HTMLElement;
    expect(b.textContent).toBe("Draft the plan");
    expect(b.closest("[data-agent-confirm]")?.getAttribute("data-agent-confirm") ?? b.getAttribute("data-agent-confirm")).toBe("Sends your answer to Ask Peakhour");
  });
});

describe("setting_editor", () => {
  it("draws G0's editor for the row with the plan's own value, and saves the plan paused through the plan route", async () => {
    m = await mount(draw(ui(EDITOR)));
    await settle(60);
    const input = m.container.querySelector<HTMLInputElement>("input")!;
    expect(input.value).toBe("3");
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "5");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new Event("blur", { bubbles: true }));
    });
    await settle();
    await click(byName("Save frequency cap paused"));
    // only this one setting travels: no GET of the plan and no whole-plan PUT
    expect(h.patch).toHaveBeenCalledTimes(1);
    expect(h.patch).toHaveBeenCalledWith(`/v1/growth/plans/${PLAN_ID}/setting`, { channel: "meta", key: "frequency_cap", value: 5 });
    expect(h.put).not.toHaveBeenCalled();
    expect(h.get).not.toHaveBeenCalledWith(`/v1/growth/plans/${PLAN_ID}`);
    expect(h.post).not.toHaveBeenCalled();
    expect(answered).toEqual(["call_ui.0"]);
  });

  it("the save carries its own plain confirm sentence (not the plan page's allow text), so an agent that allows only the page's step refuses it", async () => {
    m = await mount(draw(ui(EDITOR)));
    await settle(60);
    const { PAUSE_SENTENCE } = await import("@/lib/agent-allow");
    const said = byName("Save frequency cap paused")!.getAttribute("data-agent-confirm") ?? byName("Save frequency cap paused")!.closest("[data-agent-confirm]")?.getAttribute("data-agent-confirm");
    expect(said).toMatch(/Saves this one setting/);
    expect(said).not.toBe(PAUSE_SENTENCE);
    const a = agent((step: { confirm?: string }) => !step.confirm);
    const labels = a.snapshot().filter((e) => !e.offPage && e.component !== "more").map((e) => e.label);
    expect(labels).toContain("Meta frequency cap");
    const r = await a.act({ steps: [{ ref: "Meta frequency cap", action: "setValue", args: [7] }, { ref: "Save frequency cap paused · Frequency cap · answer 3", action: "press" }] });
    await settle();
    // the page's own allow text does not open it: the press is refused and nothing is saved
    expect(r.ok).toBe(false);
    expect(h.patch).not.toHaveBeenCalled();
  });

  it("a viewer sees the notice and cannot save; the api's canEdit=false does the same for an editor", async () => {
    h.role = "viewer";
    m = await mount(draw(ui({ ...EDITOR, roleNotice: "Only an editor, admin or owner can change a plan." })));
    await settle(60);
    expect(m.container.textContent).toContain("Only an editor, admin or owner can change a plan.");
    expect((byName("Save frequency cap paused") as HTMLButtonElement).disabled).toBe(true);
    m.unmount();
    h.role = "editor";
    m = await mount(draw(ui({ ...EDITOR, canEdit: false })));
    await settle(60);
    expect((byName("Save frequency cap paused") as HTMLButtonElement).disabled).toBe(true);
    expect(h.patch).not.toHaveBeenCalled();
  });

  it("says so when the route refuses (a role the api rechecked), and does not mark it answered", async () => {
    h.patch.mockRejectedValue(new ApiError("FORBIDDEN", "no", 403));
    m = await mount(draw(ui(EDITOR)));
    await settle(60);
    await click(byName("Save frequency cap paused"));
    expect(m.container.textContent).toContain("Only an editor, admin or owner can change a plan.");
    expect(answered).toEqual([]);
  });
});

describe("table", () => {
  it("shows the first tab, switches tabs, sorts by a sortable column and links to its source", async () => {
    m = await mount(draw(ui(TABLE)));
    const rows = () => [...m.container.querySelectorAll("tbody tr")].map((r) => r.textContent);
    expect(rows()).toEqual(["Instagram3", "Google9"]);
    await click(byName("Sort by orders"));
    expect(rows()).toEqual(["Instagram3", "Google9"]);
    await click(byName("Sort by orders"));
    expect(rows()).toEqual(["Google9", "Instagram3"]);
    expect(m.container.querySelector("th[aria-sort]")?.getAttribute("aria-sort")).toBe("descending");
    await click([...m.container.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "28 days")!);
    expect(rows()).toEqual(["Instagram30"]);
    const open = m.container.querySelector<HTMLAnchorElement>("a")!;
    expect(open.getAttribute("href")).toBe("/dashboard/commerce");
    expect(open.textContent).toContain("Open Orders");
  });
  it("an agent can find the tabs and the sort by name", async () => {
    m = await mount(draw(ui(TABLE)));
    const labels = agent().snapshot().filter((e) => !e.offPage && e.component !== "more").map((e) => e.label);
    expect(labels).toEqual(expect.arrayContaining(["Window or business · Orders by channel · answer 3"]));
  });
});

describe("progress", () => {
  const JOB = "c".repeat(24);
  it("a running background job shows its percent, polls, and Stop calls the jobs cancel route for that job only", async () => {
    m = await mount(draw(ui({ type: "progress", title: "Drafting plans", job: { kind: "bg_job", jobId: JOB }, stoppable: true })));
    expect(h.get).toHaveBeenCalledWith(`/v1/jobs/${JOB}`);
    expect(m.container.textContent).toContain("Working on it");
    expect(m.container.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("40");
    await click(byName("Stop"));
    expect(h.post).toHaveBeenCalledWith(`/v1/jobs/${JOB}/cancel`);
  });
  it("a finished job has no Stop; a plan start never has one", async () => {
    h.get.mockResolvedValue({ status: "done" });
    m = await mount(draw(ui({ type: "progress", title: "Drafting plans", job: { kind: "bg_job", jobId: JOB }, stoppable: true })));
    expect(m.container.textContent).toContain("Done");
    expect(byName("Stop")).toBeNull();
    m.unmount();
    h.get.mockResolvedValue({ plan: { ...plan, status: "starting", serverNow: "2026-12-22T10:05:00Z", start: { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] } } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID }, stoppable: true })));
    expect(m.container.textContent).toContain("Working on it");
    expect(byName("Stop")).toBeNull();
  });
  it("only a started plan is Done: a draft is not; and a failing read stops polling and says so", async () => {
    h.get.mockResolvedValue({ plan: { ...plan, status: "draft" } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } })));
    expect(m.container.textContent).not.toContain("Done");
    m.unmount();
    h.get.mockResolvedValue({ plan: { ...plan, status: "started" } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } })));
    expect(m.container.textContent).toContain("Done");
    m.unmount();
    h.get.mockReset().mockRejectedValue(new Error("down"));
    m = await mount(draw(ui({ type: "progress", title: "Drafting", job: { kind: "bg_job", jobId: JOB }, stoppable: true })));
    await settle(60);
    expect(m.container.textContent).toContain("Could not check progress");
    const calls = h.get.mock.calls.length;
    await settle(200);
    expect(h.get.mock.calls.length).toBe(calls);
  });
  it("★round 9: a starting plan is Working on it; past the SERVER's deadline it says Taking longer than usual and keeps asking (slowly), and NEVER says Did not finish before the api does", async () => {
    const start = (deadline: string) => ({ at: "2026-12-22T10:00:00Z", deadline, outcome: "in_progress", channels: [] });
    h.get.mockResolvedValue({ plan: { ...plan, status: "starting", serverNow: "2026-12-22T10:05:00Z", start: start("2026-12-22T10:15:00Z") } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } })));
    await settle(60);
    expect(m.container.textContent).toContain("Working on it");
    expect(m.container.textContent).not.toContain("Not started yet");
    m.unmount();
    h.get.mockResolvedValue({ plan: { ...plan, status: "starting", serverNow: "2026-12-22T10:40:00Z", start: start("2026-12-22T10:15:00Z") } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } })));
    await settle(60);
    expect(m.container.textContent).toContain("Taking longer than usual");
    expect(m.container.textContent).not.toContain("Did not finish");
    // the api's own final answer is what ends it
    m.unmount();
    h.get.mockResolvedValue({ plan: { ...plan, status: "start_failed", serverNow: "2026-12-22T10:40:00Z", start: { ...start("2026-12-22T10:15:00Z"), outcome: "interrupted" } } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } })));
    await settle(60);
    expect(m.container.textContent).toContain("Did not finish");
  });
  it("★round 9 (B11): a Start past the server's deadline is asked again every 30 seconds, not every 3: no read before 30 s, one at 30 s (fake timers)", async () => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      h.get.mockReset().mockImplementation(async () => ({ plan: { ...plan, status: "starting", serverNow: "2026-12-22T10:40:00Z", start: { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] } } }));
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      await act(async () => { root.render(<QueryClientProvider client={qc}>{draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } }))}</QueryClientProvider>); });
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      const reads = () => h.get.mock.calls.filter((c) => String(c[0]).startsWith("/v1/growth/plans/")).length;
      const first = reads();
      expect(first).toBeGreaterThan(0);
      expect(container.textContent).toContain("Taking longer than usual");
      await act(async () => { await vi.advanceTimersByTimeAsync(28_000); });
      expect(reads()).toBe(first);
      await act(async () => { await vi.advanceTimersByTimeAsync(2_500); });
      expect(reads()).toBe(first + 1);
    } finally {
      act(() => root.unmount());
      vi.useRealTimers();
    }
  });
  it("a draft plan is Not started: no polling and no Stop", async () => {
    h.get.mockResolvedValue({ plan: { ...plan, status: "saved_paused" } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID }, stoppable: true })));
    await settle(60);
    expect(m.container.textContent).toContain("Not started yet");
    const calls = h.get.mock.calls.length;
    await settle(200);
    expect(h.get.mock.calls.length).toBe(calls);
  });
  it("★while a reply streams the setting Save and the job Stop are disabled", async () => {
    m = await mount(draw(ui(EDITOR), { busy: true }));
    await settle(60);
    expect((byName("Save frequency cap paused") as HTMLButtonElement).disabled).toBe(true);
    m.unmount();
    m = await mount(draw(ui({ type: "progress", title: "Drafting plans", job: { kind: "bg_job", jobId: JOB }, stoppable: true }), { busy: true }));
    await settle(60);
    expect((byName("Stop") as HTMLButtonElement).disabled).toBe(true);
    await click(byName("Stop"));
    expect(h.post).not.toHaveBeenCalled();
  });
  it("no Stop when the api says this member may not stop it (stoppable false)", async () => {
    m = await mount(draw(ui({ type: "progress", title: "Drafting plans", job: { kind: "bg_job", jobId: JOB }, stoppable: false })));
    expect(m.container.textContent).toContain("Working on it");
    expect(byName("Stop")).toBeNull();
  });
  it("a plan that failed to start says it did not finish", async () => {
    h.get.mockResolvedValue({ plan: { ...plan, status: "start_failed" } });
    m = await mount(draw(ui({ type: "progress", title: "Starting", job: { kind: "plan_start", planId: PLAN_ID } })));
    expect(m.container.textContent).toContain("Did not finish");
  });
});

describe("a part the person answered is read-only in the thread", () => {
  it("shows the answer in words and no controls, for a choice, a form and a saved setting", async () => {
    const said = new Map([["call_ui.0", "Walk Club [b] (answer to: Which business?)"], ["call_ui.1", "Budget: 5000 (answer to: A few details)"], ["call_ui.2", ""]]);
    m = await mount(draw(ui(CHOICE, FORM, EDITOR), {}, said));
    expect(m.container.textContent).toContain("You answered: Walk Club [b]");
    expect(m.container.textContent).toContain("You answered: Budget: 5000");
    expect(m.container.textContent).toContain("Saved to the plan, paused");
    expect(m.container.querySelector("button, input, [role=radio]")).toBeNull();
    expect(agent().snapshot().filter((e) => !e.offPage)).toHaveLength(0);
  });
  it("an answered key is read from a reply's metadata too, so a reload keeps it", () => {
    const keys = answeredParts(new Set(), [{ role: "user", metadata: { answer: { key: "call_ui.0" } }, parts: [{ type: "text", text: "x" }] }]);
    expect(keys.has("call_ui.0")).toBe(true);
  });
  it("RA-ASK-11: an answered part says who picked it and when, and that it can no longer be changed here", async () => {
    const by = new Map([["call_ui.0", { by: "Tara", at: "2026-12-06T04:11:00Z" }]]);
    m = await mount(<AnswerParts parts={ui(CHOICE)} answered={new Map([["call_ui.0", "Walk Club"]])} answeredBy={by} env={env()} />);
    const line = m.container.querySelector("[data-slot=answered-by]")?.textContent ?? "";
    expect(line).toMatch(/^Picked by Tara, \d{1,2} Dec/);
    expect(line).toMatch(/can no longer be changed here; ask again to change it/);
  });
  it("without a recorded picker (an older answer) the part shows no 'Picked by' line", async () => {
    m = await mount(draw(ui(CHOICE), {}, new Map([["call_ui.0", "Walk Club"]])));
    expect(m.container.querySelector("[data-slot=answered-by]")).toBeNull();
    expect(m.container.textContent).toContain("You answered: Walk Club");
  });
  it("a part that waits is still live next to an answered one", async () => {
    m = await mount(draw(ui(CHOICE, FORM), {}, new Map([["call_ui.0", "Walk Club"]])));
    expect(byName("Draft the plan")).not.toBeNull();
    expect(byName("Use this business")).toBeNull();
  });
});

describe("names", () => {
  it("two parts in one message get distinct names, and the same question in another answer gets another", async () => {
    m = await mount(draw(ui(CHOICE, { ...CHOICE, title: "Which window?", options: [{ value: "7", label: "7 days" }, { value: "28", label: "28 days" }] })));
    const labels = agent().snapshot().filter((e) => !e.offPage).map((e) => e.label);
    expect(labels).toEqual(expect.arrayContaining(["Which business? · answer 3.1", "Which window? · answer 3.2"]));
  });
});
