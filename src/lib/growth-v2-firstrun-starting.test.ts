import { describe, expect, it } from "vitest";
import type { DraftOffer, FirstRunDraftResponse, StartingPlan } from "@/lib/api/growth-v2";
import { buildPlanBody, draftRequestOf, planBlockedReason, proposedCeiling, selectedOffer, shownBusinessType, startingOfferKey } from "./growth-v2-firstrun";

/**
 * GH-E: the starting plan's two questions travel with the draft request and the plan, the offer follows what the owner wants more of, and the
 * ceiling the api proposes is only ever read here, never put into the answers.
 */
const offer = (kind: DraftOffer["kind"], optimizeFor: DraftOffer["optimizeFor"], value: number): DraftOffer => ({
  kind, source: kind === "sales" ? "orders" : "win_definition", optimizeFor, label: kind, focusSuggestions: [],
  defaultTarget: optimizeFor === "value" ? { kind: "roas", value, low: 1, high: 9 } : { kind: "cost_per_outcome", value, low: 1, high: 9000, currency: "INR" }, targetSource: "playbook",
});
const plan = (over: Partial<StartingPlan> = {}): StartingPlan => ({
  businessType: { value: "store", basis: ["An online store is connected."], default: true },
  askBusinessType: true,
  businessTypes: ["store", "service_b2b", "local", "app", "other"],
  wantMore: { options: [{ key: "orders", label: "Orders" }, { key: "leads", label: "Leads" }, { key: "awareness", label: "Awareness" }, { key: "visits", label: "Visits" }], selected: "orders", default: true },
  goals: [{ kind: "sales", label: "Sales", why: "w" }],
  notOffered: [], channels: [], budget: { absent: "No history yet." }, newBusiness: true, ...over,
});
const draft = (over: Partial<FirstRunDraftResponse> = {}): FirstRunDraftResponse => ({
  alreadyActive: false, currency: "INR", timeZone: { value: "Asia/Kolkata" }, offers: [offer("leads", "count", 500), offer("sales", "value", 2.5)], locked: [], askAboutStores: false,
  playbook: { id: "p", version: 1, title: "P" }, channels: [],
  ceilingBands: { currency: "INR", bands: [{ key: "starter", amount: 30000 }, { key: "steady", amount: 60000 }, { key: "growth", amount: 120000 }] },
  excludedByGuardrails: [], startingPlan: plan(), ...over,
});

describe("the draft request carries the two new answers", () => {
  it("only the ones given", () => {
    expect(draftRequestOf({})).toEqual({});
    expect(draftRequestOf({ playbookId: "p", inPerson: false, businessType: "local", wantMore: "visits" })).toEqual({ playbookId: "p", customersVisitInPerson: false, businessType: "local", wantMore: "visits" });
  });
});

describe("what the owner wants more of preselects the outcome", () => {
  it("the starting plan's goal kind wins over the first offer, and a chosen offer wins over both", () => {
    const d = draft();
    expect(startingOfferKey(d)).toBe("sales:orders");
    expect(selectedOffer(d, { ceiling: "" })?.kind).toBe("sales");
    expect(selectedOffer(d, { ceiling: "", offer: "leads:win_definition" })?.kind).toBe("leads");
  });
  it("a goal that is not offered, or no starting plan, leaves the first offer", () => {
    expect(selectedOffer(draft({ startingPlan: plan({ goals: [{ kind: "traffic", label: "Traffic", why: "w" }] }) }), { ceiling: "" })?.kind).toBe("leads");
    expect(startingOfferKey(draft({ startingPlan: undefined }))).toBeUndefined();
    expect(selectedOffer(draft({ startingPlan: undefined }), { ceiling: "" })?.kind).toBe("leads");
  });
});

describe("the kind of business is sent with the plan", () => {
  const typed = { ceiling: "50000" };
  it("the owner's answer is sent; a detected kind they never touched is shown but not recorded; one the api needs no answer for is sent", () => {
    expect(shownBusinessType(draft(), {})).toBe("store");
    expect(shownBusinessType(draft(), { businessType: "app" })).toBe("app");
    expect(buildPlanBody(draft(), typed)).not.toHaveProperty("businessType");
    expect(buildPlanBody(draft({ startingPlan: plan({ askBusinessType: false }) }), typed)?.businessType).toBe("store");
    expect(buildPlanBody(draft(), { ...typed, businessType: "local" })?.businessType).toBe("local");
  });
  it("a draft without a starting plan sends none", () => {
    expect(buildPlanBody(draft({ startingPlan: undefined }), { ceiling: "50000", offer: "sales:orders" })).not.toHaveProperty("businessType");
  });
});

describe("the proposed ceiling is only read", () => {
  it("comes from the starting plan's budget, else the draft's own proposal, else nothing", () => {
    const b = { value: { amount: 45000, currency: "INR" }, basis: ["why"], default: false, needsConfirmation: true as const };
    expect(proposedCeiling(draft({ startingPlan: plan({ budget: b }) }))).toEqual({ amount: 45000, currency: "INR", basis: ["why"], default: false });
    expect(proposedCeiling(draft({ ceilingProposal: { value: { amount: 9000, currency: "INR" }, basis: ["x"], default: true } }))?.amount).toBe(9000);
    expect(proposedCeiling(draft({ ceilingProposal: { absent: "none" } }))).toBeUndefined();
  });
  it("is never put into the answers: with no ceiling typed the plan is not sendable, whatever is proposed", () => {
    const d = draft({ ceilingProposal: { value: { amount: 9000, currency: "INR" }, basis: ["x"], default: true } });
    expect(planBlockedReason(d, { ceiling: "" }, true)).toBe("Enter your monthly ceiling.");
    expect(buildPlanBody(d, { ceiling: "" })).toBeUndefined();
  });
});
