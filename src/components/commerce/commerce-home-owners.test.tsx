import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// FIGS: the split by owner is ONE definition (Growth credited, else a post, else the store's own) and its rows add up to the total.
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (minor: number) => `$${(minor / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("next/link", () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

const { OwnerRows } = await import("./commerce-home");

const data = (byOwner: unknown) => ({ ordersRead: true, currency: "USD", byOwner }) as never;

describe("OwnerRows (FIGS)", () => {
  it("names the three parts by the one owner rule, never the old ad-click wording", () => {
    const html = renderToStaticMarkup(
      <OwnerRows words="last 30 days" data={data({ growth: { gmvMinor: 3000, orderCount: 1 }, content: { gmvMinor: 2000, orderCount: 1 }, store: { gmvMinor: 5000, orderCount: 3 } })} />,
    );
    expect(html).toContain("From ads (Growth)");
    expect(html).toContain("From posts (Content)");
    expect(html).not.toContain("Orders with an ad click");
    expect(html).not.toContain("Not counted yet");
    // 30 + 20 + 50 of 100: the shares add to 100
    expect(html).toContain("30%");
    expect(html).toContain("20%");
    expect(html).toContain("50%");
  });
});
