// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { CreativeView } from "@/lib/api/creative-studio";
import { parseEasyBlock } from "@/lib/api/studio-easy";
import { briefFromPlan, easyStage, patchFromPlan, peekHandOff, handOff, readSession, wasBought, writeSession } from "@/lib/studio-easy";

// A plain in-memory storage: the same on every runner.
const store = new Map<string, string>();
const memory = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() };
Object.defineProperty(window, "localStorage", { configurable: true, value: memory });
Object.defineProperty(window, "sessionStorage", { configurable: true, value: memory });

const plan = { title: "Thank our customers", why: "w", products: [], language: "en", format: "feed" as const, timeZone: "UTC" };
const view = (over: Record<string, unknown>) => ({ status: "previews_ready", jobs: [], finals: [], versions: [], previews: [], ...over }) as unknown as CreativeView;
const p = (id: string, state: string) => ({ id, state });

describe("the plan as a brief", () => {
  it("a plan with no product still says what the picture shows", () => {
    expect(briefFromPlan(plan).scene).toBe("Thank our customers");
    expect(briefFromPlan({ ...plan, line: "A great year" }).scene).toBe("A great year");
  });
  it("the idea is added only when asked, and a change clears an emptied description", () => {
    const withProduct = { ...plan, ideaId: "i", ideaKind: "plan", products: [{ id: "p", title: "P" }] };
    expect(briefFromPlan(withProduct)).not.toHaveProperty("ideaId");
    expect(briefFromPlan(withProduct, true)).toMatchObject({ ideaId: "i", ideaKind: "plan" });
    expect(patchFromPlan(withProduct)).toMatchObject({ scene: "" });
    expect(patchFromPlan(withProduct)).not.toHaveProperty("kind");
  });
  it("cuts to the api's own limits", () => {
    const b = briefFromPlan({ ...plan, line: "x".repeat(200), scene: "y".repeat(400) });
    expect([b.line!.length, b.scene!.length]).toEqual([140, 280]);
  });
});

describe("all set aside", () => {
  it("is the merchant's choice, not a failure", () => {
    expect(easyStage(view({ previews: [], earlier: [p("a", "skipped")] }))).toBe("aside");
    expect(easyStage(view({ status: "has_final", previews: [], earlier: [] }))).toBe("aside");
    expect(easyStage(view({ status: "previews_failed", previews: [p("a", "failed")] }))).toBe("failed");
  });
});

describe("where a creative stands", () => {
  it("walks brief, making, pick, finalizing, post and sent", () => {
    expect(easyStage(view({ status: "brief" }))).toBe("start");
    expect(easyStage(view({ status: "making_previews" }))).toBe("making");
    expect(easyStage(view({ jobs: [{ kind: "more" }] }))).toBe("making");
    expect(easyStage(view({ previews: [p("a", "ready")] }))).toBe("pick");
    expect(easyStage(view({ previews: [p("a", "finalizing")], finals: [{ id: "f", previewId: "a", state: "making" }] }))).toBe("finalizing");
    const done = { previews: [p("a", "final_ready")], finals: [{ id: "f", previewId: "a", state: "ready" }] };
    expect(easyStage(view(done))).toBe("post");
    expect(easyStage(view({ ...done, versions: [{ finalId: "f", state: "published" }] }))).toBe("sent");
    expect(easyStage(view({ status: "previews_failed" }))).toBe("failed");
  });
  it("a final that did not come through is offered again, by its newest try", () => {
    expect(easyStage(view({ previews: [p("a", "final_failed")], finals: [{ id: "f2", previewId: "a", state: "failed" }, { id: "f1", previewId: "a", state: "ready" }] }))).toBe("pick");
  });
});

describe("was the press already bought", () => {
  it("previews, one more and a final are each read from the creative", () => {
    expect(wasBought(view({ status: "brief" }), { kind: "previews" })).toBe(false);
    expect(wasBought(view({ status: "previews_failed" }), { kind: "previews" })).toBe(false);
    expect(wasBought(view({ status: "making_previews" }), { kind: "previews" })).toBe(true);
    expect(wasBought(view({ previews: [p("a", "ready")] }), { kind: "more", had: 1 })).toBe(false);
    expect(wasBought(view({ previews: [p("a", "ready"), p("b", "rendering")] }), { kind: "more", had: 1 })).toBe(true);
    expect(wasBought(view({ previews: [p("a", "shortlisted")] }), { kind: "final", previewId: "a" })).toBe(false);
    expect(wasBought(view({ finals: [{ previewId: "a", state: "failed" }] }), { kind: "final", previewId: "a" })).toBe(false);
    expect(wasBought(view({ finals: [{ previewId: "a", state: "queued" }] }), { kind: "final", previewId: "a" })).toBe(true);
  });
});

describe("what the browser remembers", () => {
  beforeEach(() => window.localStorage.clear());
  it("hands the plan to Advanced only for the same business", () => {
    handOff("b1", { plan });
    expect(peekHandOff("b1")?.plan.title).toBe(plan.title);
    expect(peekHandOff("b2")).toBeNull();
  });
});

describe("a stream block", () => {
  it("reads the event name from its line or its data, and skips what it cannot read", () => {
    expect(parseEasyBlock('event: step\ndata: {"key":"a","text":"t"}')).toEqual({ event: "step", key: "a", text: "t" });
    expect(parseEasyBlock('data: {"type":"step","key":"a","text":"t"}')).toEqual({ event: "step", key: "a", text: "t" });
    expect(parseEasyBlock("event: step\ndata: {nope")).toBeNull();
    expect(parseEasyBlock('event: step\ndata: {"key":"a","text":""}')).toBeNull();
  });
});
