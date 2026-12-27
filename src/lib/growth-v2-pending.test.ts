import { describe, expect, it } from "vitest";
import type { ConfirmPlanBody } from "@/lib/api/growth-v2";
import { PENDING_PLAN_TTL_MS, parsePendingPlan, pendingPlanKey, serializePendingPlan } from "./growth-v2-pending";

const body: ConfirmPlanBody = { goals: [], currency: "INR", monthlyCeiling: 20000 };

describe("the remembered pending plan", () => {
  const now = 1_000_000_000_000;
  it("keys by business", () => {
    expect(pendingPlanKey("b1")).not.toBe(pendingPlanKey("b2"));
  });
  it("round-trips inside the link's 24 hours", () => {
    const raw = serializePendingPlan(body, now);
    expect(parsePendingPlan(raw, now + 1000)).toEqual({ sentAt: now, body });
    expect(parsePendingPlan(raw, now + PENDING_PLAN_TTL_MS - 1)?.sentAt).toBe(now);
  });
  it("expires with the link", () => {
    expect(parsePendingPlan(serializePendingPlan(body, now), now + PENDING_PLAN_TTL_MS)).toBeUndefined();
  });
  it("reads nothing from a missing, garbled, future or half-shaped value", () => {
    expect(parsePendingPlan(null, now)).toBeUndefined();
    expect(parsePendingPlan("{nope", now)).toBeUndefined();
    expect(parsePendingPlan(serializePendingPlan(body, now + 5000), now)).toBeUndefined();
    expect(parsePendingPlan(JSON.stringify({ sentAt: now, body: { goals: "x" } }), now)).toBeUndefined();
    expect(parsePendingPlan(JSON.stringify({ sentAt: now }), now)).toBeUndefined();
  });
});
