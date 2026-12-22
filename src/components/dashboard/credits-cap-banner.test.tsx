import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ balance: undefined as unknown }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/hooks/use-credits", async (orig) => ({ ...(await orig<typeof import("@/hooks/use-credits")>()), useCreditsBalance: () => ({ data: h.balance, isLoading: false }) }));

const { CreditCapBanner } = await import("./credits-cap-banner");

const base = { unlimited: false, plan: "none", metric: "ai.credits.consumed", hardCap: 0, softCap: 0, used: 0, chargedUsed: 0, blocked: true, remaining: 0, boostAddonKey: null, topUpBalance: 0, topUpDrawn: 0, topUpUsable: false };

describe("the cap banner with no active plan (A1)", () => {
  it("says no active plan with the plan link, and never a limit or a reset date", () => {
    h.balance = { ...base, state: "no_plan" }; // no resetAt, no windowStartAt
    const html = renderToStaticMarkup(<CreditCapBanner />);
    expect(html).toContain("No active subscription. Choose a subscription to resume.");
    expect(html).toContain('href="/dashboard/settings/billing"');
    expect(html).not.toMatch(/limit reached|Invalid Date|until/i);
  });

  it("an ordinary spent wallet still gets the limit copy (old api shape, with a reset date)", () => {
    h.balance = { ...base, plan: "suite", hardCap: 5000, softCap: 4500, used: 5000, topUpUsable: true, windowStartAt: "2026-08-04T00:00:00Z", resetAt: "2026-09-12T06:19:00Z" };
    expect(renderToStaticMarkup(<CreditCapBanner />)).toMatch(/Monthly Peaks limit reached/);
  });

  it("a spent wallet from an api that sent no reset date does not print 'Invalid Date'", () => {
    h.balance = { ...base, plan: "suite", hardCap: 5000, softCap: 4500, used: 5000, topUpUsable: true };
    expect(renderToStaticMarkup(<CreditCapBanner />)).not.toMatch(/Invalid Date/);
  });
});

describe("the cap banner sentences, exactly (A1)", () => {
  const spent = { ...base, plan: "suite", hardCap: 5000, softCap: 4500, used: 5000, topUpUsable: true };
  const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;|&apos;/g, "'");

  it("hard cap, with a reset date: names the date", () => {
    h.balance = { ...spent, resetAt: "2026-09-12T06:19:00Z", windowStartAt: "2026-08-04T00:00:00Z" };
    expect(text(renderToStaticMarkup(<CreditCapBanner />))).toMatch(/Monthly Peaks limit reached\. Your store's assistant is not answering shoppers, and new work will not start, until [^.]+. Buy Peaks to resume immediately\./);
  });
  it("hard cap, with NO reset date: the clause is dropped, with no stray comma or placeholder", () => {
    h.balance = { ...spent };
    expect(text(renderToStaticMarkup(<CreditCapBanner />))).toContain("Monthly Peaks limit reached. Your store's assistant is not answering shoppers, and new work will not start. Buy Peaks to resume immediately.");
  });
  it("soft cap with NO reset date: the 'Resets on' clause is dropped", () => {
    h.balance = { ...spent, blocked: false, used: 4600 };
    const t = text(renderToStaticMarkup(<CreditCapBanner />));
    expect(t).toContain("Your store's assistant stops answering shoppers when the limit is reached.");
    expect(t).not.toMatch(/Resets on|undefined|Invalid/);
  });
});
