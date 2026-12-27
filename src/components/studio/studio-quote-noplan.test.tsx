import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ balance: undefined as unknown }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-credits", async (orig) => ({ ...(await orig<typeof import("@/hooks/use-credits")>()), useCreditsBalance: () => ({ data: h.balance }) }));

const { QuoteBlock, usePeaksLeft, StudioNoPlanProvider } = await import("./studio-quote");

const base = { unlimited: false, plan: "suite", metric: "ai.credits.consumed", hardCap: 5000, softCap: 4500, used: 100, chargedUsed: 100, blocked: false, remaining: 4900, boostAddonKey: null, topUpBalance: 0, topUpDrawn: 0, topUpUsable: true, resetAt: "2026-09-12T00:00:00Z", windowStartAt: "2026-08-12T00:00:00Z" };
const block = () => renderToStaticMarkup(<StudioNoPlanProvider><QuoteBlock state="quote" peaks={120} kind="total" left={4900} /></StudioNoPlanProvider>);

describe("the Studio price line with no active plan (A1)", () => {
  it("says no active plan with the plan link instead of a price nobody can pay, and no 'left' figure", () => {
    h.balance = { ...base, state: "no_plan", remaining: 0, blocked: true, hardCap: 0, softCap: 0, topUpUsable: false, resetAt: undefined, windowStartAt: undefined };
    const html = block();
    expect(html).toContain("No active subscription. Choose a subscription to resume.");
    expect(html).toContain('href="/dashboard/settings/billing"');
    expect(html).not.toMatch(/left this month|120/);
  });
  it("an ordinary balance still shows the price", () => {
    h.balance = base;
    const html = block();
    expect(html).toContain("120");
    expect(html).not.toContain("No active subscription");
  });
  it("usePeaksLeft is null for no plan (never 0)", () => {
    h.balance = { ...base, state: "no_plan", remaining: 0 };
    const C = () => <i>{String(usePeaksLeft())}</i>;
    expect(renderToStaticMarkup(<C />)).toBe("<i>null</i>");
  });
});

describe("Studio confirms with no active plan (A1)", () => {
  const noPlanBalance = { ...base, state: "no_plan", remaining: 0, blocked: true, hardCap: 0, softCap: 0, topUpUsable: false, resetAt: undefined, windowStartAt: undefined };

  it("a FREE step keeps the word Free (free work is not gated by the plan)", () => {
    h.balance = noPlanBalance;
    const html = renderToStaticMarkup(
      <StudioNoPlanProvider>
        <QuoteBlock state="quote" free kind="total" left={null} />
      </StudioNoPlanProvider>,
    );
    expect(html).not.toContain("No active subscription");
    expect(html).toMatch(/Free/);
  });

  it("the Make final bar drops the price and holds Make; a free step keeps its button", async () => {
    const { MakeFinalBarView } = await import("./make-final");
    h.balance = noPlanBalance;
    const bar = (free: boolean) =>
      renderToStaticMarkup(
        <StudioNoPlanProvider>
          <MakeFinalBarView count={2} final="on" quote={{ state: "quote", peaks: 120, free }} canMake onMake={() => {}} />
        </StudioNoPlanProvider>,
      );
    const paid = bar(false);
    expect(paid).not.toContain("120 Peaks");
    expect(paid).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Make/);
    expect(bar(true)).not.toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Make/);
  });

  it("an ordinary business keeps its price and a live Make", async () => {
    const { MakeFinalBarView } = await import("./make-final");
    h.balance = base;
    const html = renderToStaticMarkup(
      <StudioNoPlanProvider>
        <MakeFinalBarView count={2} final="on" quote={{ state: "quote", peaks: 120 }} canMake onMake={() => {}} />
      </StudioNoPlanProvider>,
    );
    expect(html).toContain("120 Peaks");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Make/);
  });
});
