import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/p", useRouter: () => ({ replace: () => {} }), useSearchParams: () => new URLSearchParams("") }));

const { BudgetReached } = await import("./pricing-page");

describe("BudgetReached (C1)", () => {
  it("shows the api's sentence and the way to raise the budget, and no Retry", () => {
    const html = renderToStaticMarkup(<BudgetReached sentence="The pricing agent has used its Peaks for the month. Nothing was charged." />);
    expect(html).toContain("The pricing agent has used its Peaks for the month. Nothing was charged.");
    expect(html).toContain('href="/dashboard/settings/autonomy"');
    expect(html).not.toMatch(/Try again|Retry/);
  });
});
