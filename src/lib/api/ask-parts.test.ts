import { describe, expect, it } from "vitest";
import { answeredParts, choiceReply, formReply, jobCancelRoute, missingFields, readUiParts, type FormPart } from "./ask-parts";

const choice = { type: "choice", title: "Which business?", options: [{ value: "a", label: "Table Story" }, { value: "b", label: "Walk Club", hint: "Pune" }] };
const form = { type: "form", title: "A few details", submitLabel: "Draft the plan", fields: [{ name: "budget", label: "Budget", kind: "number", required: true }, { name: "launch", label: "Launch", kind: "date" }, { name: "rush", label: "Rush", kind: "switch" }, { name: "tone", label: "Tone", kind: "select", options: [{ value: "warm", label: "Warm" }, { value: "bold", label: "Bold" }] }] };
const table = { type: "table", title: "Orders", columns: [{ key: "a", label: "A", sortable: true }], rows: [{ a: 1 }], source: { label: "Orders", href: "/dashboard/commerce" } };

describe("readUiParts", () => {
  it("reads each kind with a key <toolCallId>.<n>", () => {
    const out = readUiParts("call_1", { parts: [choice, form, table, { type: "progress", title: "Starting", state: "running" }] });
    expect(out.map((p) => [p.key, p.part.type])).toEqual([["call_1.0", "choice"], ["call_1.1", "form"], ["call_1.2", "table"], ["call_1.3", "progress"]]);
  });
  it("keeps the index of a part that is dropped (the api numbers its own output)", () => {
    const out = readUiParts("c", { parts: [{ type: "nope" }, choice] });
    expect(out.map((p) => p.key)).toEqual(["c.1"]);
  });
  it("drops what it does not understand: no id, an old string output, a lone option, a table with an off-site or missing source, a select with no options", () => {
    expect(readUiParts(undefined, { parts: [choice] })).toEqual([]);
    expect(readUiParts("c", "[earlier ui result omitted]")).toEqual([]);
    expect(readUiParts("c", { parts: [{ ...choice, options: [choice.options[0]] }] })).toEqual([]);
    expect(readUiParts("c", { parts: [{ ...table, source: { label: "x", href: "https://evil.example" } }] })).toEqual([]);
    expect(readUiParts("c", { parts: [{ ...table, source: { label: "x", href: "//evil.example" } }] })).toEqual([]);
    expect(readUiParts("c", { parts: [{ ...table, source: undefined }] })).toEqual([]);
    expect(readUiParts("c", { parts: [{ ...form, fields: [{ name: "x", label: "X", kind: "select" }] }] })).toEqual([]);
    expect(readUiParts("c", { parts: [{ type: "setting_editor", planId: "zz", channel: "meta", row: {} }] })).toEqual([]);
  });
  it("a table without tabs is one tab; cells that are not text or numbers are dropped; at most 50 rows", () => {
    const t = readUiParts("c", { parts: [{ ...table, rows: Array.from({ length: 60 }, () => ({ a: 1, b: { x: 1 }, c: "ok" })) }] })[0]!.part as { tabs: Array<{ rows: Array<Record<string, unknown>> }> };
    expect(t.tabs).toHaveLength(1);
    expect(t.tabs[0]!.rows).toHaveLength(50);
    expect(t.tabs[0]!.rows[0]).toEqual({ a: 1, c: "ok" });
  });
  it("only a background job is stoppable, whatever the output says", () => {
    const planId = "a".repeat(24);
    const p = (job: unknown, stoppable = true) => (readUiParts("c", { parts: [{ type: "progress", title: "T", job, stoppable }] })[0]!.part as { stoppable: boolean }).stoppable;
    expect(p({ kind: "bg_job", jobId: planId })).toBe(true);
    expect(p({ kind: "plan_start", planId })).toBe(false);
    expect(p(undefined)).toBe(false);
    expect(p({ kind: "bg_job", jobId: "not-an-id" })).toBe(false);
  });
  it("a setting editor needs a 24-hex plan id, a known channel and a row", () => {
    const planId = "b".repeat(24);
    const ok = { type: "setting_editor", planId, planName: "Diwali", currency: "INR", channel: "google", row: { key: "k", type: "number", label: "L" }, canEdit: true };
    expect(readUiParts("c", { parts: [ok] })).toHaveLength(1);
    expect(readUiParts("c", { parts: [{ ...ok, channel: "myspace" }] })).toEqual([]);
    expect(readUiParts("c", { parts: [{ ...ok, canEdit: "yes" }] })).toHaveLength(1);
    expect((readUiParts("c", { parts: [{ ...ok, canEdit: "yes" }] })[0]!.part as { canEdit: boolean }).canEdit).toBe(false);
  });
});

describe("replies", () => {
  const c = readUiParts("c", { parts: [choice] })[0]!.part as Parameters<typeof choiceReply>[0];
  it("a pick says the label, the value when it differs, and what it answers", () => {
    expect(choiceReply(c, ["b"])).toBe("Walk Club [b] (answer to: Which business?)");
    expect(choiceReply(c, ["a", "b"])).toBe("Table Story [a], Walk Club [b] (answer to: Which business?)");
    expect(choiceReply(c, ["zzz"])).toBe(" (answer to: Which business?)");
  });
  const f = readUiParts("c", { parts: [form] })[0]!.part as FormPart;
  it("a form reply lists the filled fields in the form's order, in words", () => {
    expect(formReply(f, { budget: 30000, rush: true, tone: "bold", launch: "" })).toBe("Budget: 30000; Rush: yes; Tone: Bold (answer to: A few details)");
    expect(formReply(f, {})).toBe("No details (answer to: A few details)");
  });
  it("names a product by its label as well as its id", () => {
    const p = readUiParts("c", { parts: [{ type: "form", title: "T", submitLabel: "Go", fields: [{ name: "item", label: "Product", kind: "product" }] }] })[0]!.part as FormPart;
    expect(formReply(p, { item: ["p1"] }, { p1: "Hamper" })).toBe("Product: Hamper [p1] (answer to: T)");
  });
  it("reports the required fields still missing, and a date range that ends before it starts", () => {
    expect(missingFields(f, {})).toEqual(["Budget"]);
    expect(missingFields(f, { budget: 5 })).toEqual([]);
    const r = readUiParts("c", { parts: [{ type: "form", title: "T", submitLabel: "Go", fields: [{ name: "when", label: "When", kind: "daterange", required: true }] }] })[0]!.part as FormPart;
    expect(missingFields(r, { when: { start: "2026-12-10", end: "2026-12-01" } })).toEqual(["When"]);
    expect(missingFields(r, { when: { start: "2026-12-01", end: "2026-12-10" } })).toEqual([]);
  });
});

describe("answeredParts", () => {
  it("reads the api's u:<key> memory and the replies in the transcript, with their words", () => {
    const m = answeredParts(new Set(["u:c.0", "call_9", "x"]), [
      { role: "assistant", parts: [] },
      { role: "user", metadata: { answer: { key: "d.1", kind: "choice", value: "b" } }, parts: [{ type: "text", text: "Walk Club [b] (answer to: Which?)" }] },
      { role: "assistant", metadata: { answer: { key: "no.0" } }, parts: [] },
    ]);
    expect([...m.keys()].sort()).toEqual(["c.0", "d.1"]);
    expect(m.get("d.1")).toBe("Walk Club [b] (answer to: Which?)");
    expect(m.get("c.0")).toBe("");
  });
});

describe("jobCancelRoute", () => {
  it("is the jobs cancel route for a real job id and nothing else", () => {
    expect(jobCancelRoute("a".repeat(24))).toBe(`/v1/jobs/${"a".repeat(24)}/cancel`);
    expect(jobCancelRoute("../growth/plans")).toBeNull();
    expect(jobCancelRoute(`${"a".repeat(24)}/x`)).toBeNull();
  });
});
