// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ words: vi.fn(), quoted: [] as string[] }));
vi.mock("@/hooks/use-peaks-quote", () => ({
  usePeaksQuote: (action: string) => { h.quoted.push(action); return { quote: { peaks: 4, token: "quote-1" }, loading: false, unavailable: false }; },
  quoteTokenFor: (p: { quote?: { token: string } }) => (p.quote ? { quoteToken: p.quote.token } : {}),
}));
vi.mock("./use-plan-drafts", () => ({ usePlanWords: () => ({ mutateAsync: h.words, isPending: false }) }));

const { PlanWords } = await import("./plan-words");
const { draftPlan } = await import("@/lib/api/campaign-plan");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;

const CONN = { meta: "connected", google: "connected", linkedin: "absent", x: "absent" } as const;
/** A plan the way G7 drafts it: split by cost per result, drafted by Peakhour's weekly run. */
const g7Plan: CampaignPlan = {
  ...draftPlan({ goal: "orders", text: "Christmas hampers", budget: 5000 }, { id: "plan-77", now: new Date("2026-12-07T09:00:00Z"), currency: "INR", connections: CONN }),
  channelShares: { meta: 70, google: 30 },
  draftedBy: { week: "2026-W50", suggestion: "occasion:christmas" },
};

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; h.words.mockReset(); h.quoted.length = 0; });

async function mount(onApply: (p: CampaignPlan) => void) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><PlanWords plan={g7Plan} connections={CONN} canEdit onApply={onApply} /></QueryClientProvider>); });
}
async function type(value: string) {
  const input = host!.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const apply = () => [...host!.querySelectorAll("button")].find((b) => b.textContent?.includes("Apply")) as HTMLButtonElement;

describe("Change the plan in words, on a G7 draft", () => {
  it("is priced from growth.plan_in_words and shows that price in Peaks", async () => {
    await mount(() => {});
    expect(h.quoted).toContain("growth.plan_in_words");
    expect(apply().textContent).toContain("4 Peaks");
    expect(host!.textContent).not.toMatch(/[₹$£]/);
  });
  it("sends the sentence with the current plan's id and the quote, then applies what came back to that plan", async () => {
    h.words.mockResolvedValue({ fields: { budget: 8000, endDate: "2026-12-24" }, restatement: "Budget is now 8,000 and it ends on 24 December." });
    const applied: CampaignPlan[] = [];
    await mount((p) => applied.push(p));
    expect(apply().disabled).toBe(true);
    await type("make the budget 8000 and end on Christmas Eve");
    expect(apply().disabled).toBe(false);
    await act(async () => { apply().click(); });
    expect(h.words).toHaveBeenCalledWith(expect.objectContaining({ text: "make the budget 8000 and end on Christmas Eve", currency: "INR", planId: "plan-77", quoteToken: "quote-1" }));
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ id: "plan-77", budget: 8000, endDate: "2026-12-24", channelShares: { meta: 70, google: 30 }, draftedBy: { week: "2026-W50" } });
    expect(host!.textContent).toContain("Budget is now 8,000");
  });
  it("changes nothing and says nothing was charged when the price moved under the person", async () => {
    const { ApiError } = await import("@/lib/api");
    h.words.mockRejectedValue(new ApiError("QUOTE_NOT_HONOURED", "moved", 409));
    const applied: CampaignPlan[] = [];
    await mount((p) => applied.push(p));
    await type("make the budget 8000");
    await act(async () => { apply().click(); });
    expect(applied).toHaveLength(0);
    expect(host!.textContent).toContain("You were not charged");
  });
});
