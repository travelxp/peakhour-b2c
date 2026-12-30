// @vitest-environment jsdom
/** The picker prices the plan the business holds at what it pays for it, not at the newest version (price moves, 2026-12-30). */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const h = vi.hoisted(() => ({ summary: undefined as unknown }));
const plan = (tier: string, name: string, over: Record<string, unknown>) => ({ tier, name, products: [tier], amount: 5499, yearly: null, currency: "INR", interval: "month", termPrices: [{ term: "monthly", amount: 5499 }], trialDays: 0, taxIncluded: true, recommended: false, isCurrent: false, trialApplies: false, ...over });
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQuery: ({ queryKey }: { queryKey: unknown[] }) =>
    queryKey[0] === "billing-plans"
      ? { data: { country: "IN", purchasable: true, plans: [plan("suite", "Suite", { isCurrent: true, heldTerm: "monthly" }), plan("other", "Other", {})] }, isLoading: false, isError: false }
      : { data: undefined, isPending: true },
}));
vi.mock("@/hooks/use-billing-summary", () => ({ useBillingSummary: () => ({ data: h.summary }) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));
vi.mock("@/lib/api", () => ({ api: {}, ApiError: class extends Error {} }));
vi.mock("sonner", () => ({ toast: {} }));
vi.mock("./payment-modal-lazy", () => ({ PaymentModal: () => null }));
const { UpgradePlanDialog } = await import("./upgrade-plan-dialog");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const cards = () => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root.render(<UpgradePlanDialog open onOpenChange={() => {}} />));
  const all = [...document.querySelectorAll('[role="dialog"] button')].map((b) => b.textContent ?? "");
  return { held: all.find((t) => t.startsWith("Suite"))!, other: all.find((t) => t.startsWith("Other"))! };
};
const summaryOf = (amount: number | null) => ({ products: [{ tier: "suite", interval: "month", amount, currency: "INR" }] });
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("the card of the plan held", () => {
  it("★shows what they pay, and the others the newest price", () => {
    h.summary = summaryOf(4999);
    const { held, other } = cards();
    expect(held).toContain("4,999");
    expect(held).not.toContain("5,499");
    expect(other).toContain("5,499");
  });
  it("★shows no amount when the summary does not say, never the newest one or 0", () => {
    for (const summary of [undefined, summaryOf(null)]) {
      h.summary = summary;
      const { held } = cards();
      expect(held).toContain("Current plan");
      expect(held).not.toMatch(/\d/);
      act(() => root.unmount());
      document.body.innerHTML = "";
    }
    h.summary = undefined;
    cards();
  });
});
