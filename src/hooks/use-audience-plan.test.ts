import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn() } }));

import { chargedTaskRefusal, toastChargedRefusal } from "./use-audience-plan";

/**
 * C7: a charged task that did not start says so in the api's words. Both refusals happen before the model is called, so the
 * merchant is told nothing was charged (the api's sentence does), and the title says what happened.
 */
describe("chargedTaskRefusal with no active plan (A1)", () => {
  it("PLAN_INACTIVE is the no-plan sentence with the plan link, whatever the api's own message says", () => {
    expect(chargedTaskRefusal("PLAN_INACTIVE", "api words")).toEqual({ title: "No active subscription.", description: "Choose a subscription to resume. Nothing was charged.", action: { label: "Choose a subscription", href: "/dashboard/settings/billing" } });
  });
});

describe("chargedTaskRefusal", () => {
  it("too few credits: the title says it, and the api's sentence (price, what is left, what to do) is the description", () => {
    const msg = "This takes 175 Peaks and you have 40 left. Nothing was started and nothing was charged. Add Peaks, or wait for your allowance to reset.";
    expect(chargedTaskRefusal("CREDITS_EXHAUSTED", msg)).toEqual({ title: "You don't have enough Peaks for this.", description: msg });
  });
  it("a double press: the title says it is already running, and that it is charged once", () => {
    expect(chargedTaskRefusal("ACT_ALREADY_RUNNING", undefined)).toEqual({ title: "This is already running.", description: "Wait for it to finish. You will be charged once." });
  });
  it("a refusal with no message still tells the merchant nothing was charged", () => {
    expect(chargedTaskRefusal("CREDITS_EXHAUSTED", "")?.description).toMatch(/nothing was charged/i);
  });
  it("any other code is not ours (the PASS case: the generic handlers still get it)", () => {
    for (const code of ["RATE_LIMITED", "NOT_CONNECTED", "QUOTE_NOT_HONOURED", undefined]) expect(chargedTaskRefusal(code, "x")).toBeUndefined();
  });
});

describe("toastChargedRefusal (the one toast every charged-task site shows)", () => {
  beforeEach(() => toastError.mockClear());
  it("no active plan: the toast carries the Choose a plan action", () => {
    toastChargedRefusal(chargedTaskRefusal("PLAN_INACTIVE", "api words")!);
    const [title, opts] = toastError.mock.calls[0] as [string, { description: string; action?: { label: string } }];
    expect(title).toBe("No active subscription.");
    expect(opts.description).toBe("Choose a subscription to resume. Nothing was charged."); // the title says no active plan once
    expect(opts.action?.label).toBe("Choose a subscription");
    expect(opts).toMatchObject({ id: "plan-inactive", duration: Infinity });
  });
  it("the action opens the plan page through the caller's router, not a full reload", () => {
    const go = vi.fn();
    toastChargedRefusal(chargedTaskRefusal("PLAN_INACTIVE", undefined)!, go);
    (toastError.mock.calls[0] as [string, { action: { onClick: () => void } }])[1].action.onClick();
    expect(go).toHaveBeenCalledWith("/dashboard/settings/billing");
  });
  it("any other refusal has no action", () => {
    toastChargedRefusal(chargedTaskRefusal("ACT_ALREADY_RUNNING", undefined)!);
    expect((toastError.mock.calls[0] as [string, { action?: unknown }])[1].action).toBeUndefined();
  });
});
