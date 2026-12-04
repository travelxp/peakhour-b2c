import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ balance: undefined as unknown }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<typeof import("@tanstack/react-query")>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-explain", () => ({
  useExplain: () => ({ query: { isLoading: false, data: { available: true, narration: null, stale: false } }, generate: { isPending: false, mutate: vi.fn() } }),
}));
vi.mock("@/hooks/use-credits", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-credits")>()),
  useCreditsBalance: () => ({ data: h.balance }),
  useCreditsRateCard: () => ({ data: { useCases: [] } }),
}));

const { ExplainCard } = await import("./explain-card");

const base = { unlimited: false, plan: "suite", metric: "ai.credits.consumed", hardCap: 5000, softCap: 4500, used: 100, chargedUsed: 100, blocked: false, remaining: 4900, boostAddonKey: null, topUpBalance: 0, topUpDrawn: 0, topUpUsable: true };

describe("the Explain card with no active plan (A1)", () => {
  it("says no active plan with the plan link, disables the button, and never says out of Peaks or top up", () => {
    h.balance = { ...base, state: "no_plan", blocked: true, remaining: 0, hardCap: 0, softCap: 0, topUpUsable: false };
    const html = renderToStaticMarkup(<ExplainCard surface={"overview" as never} />);
    expect(html).toContain("No active subscription. Choose a subscription to resume.");
    expect(html).toContain('href="/dashboard/settings/billing"');
    expect(html).toContain("Choose a subscription");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*Explain this week/);
    expect(html).not.toMatch(/out of Peaks|top up/i);
  });
  it("an out-of-Peaks wallet keeps its own words", () => {
    h.balance = { ...base, blocked: true, remaining: 0, used: 5000, resetAt: "2026-09-12T00:00:00Z", windowStartAt: "2026-08-12T00:00:00Z" };
    expect(renderToStaticMarkup(<ExplainCard surface={"overview" as never} />)).toContain("out of Peaks");
  });
});
