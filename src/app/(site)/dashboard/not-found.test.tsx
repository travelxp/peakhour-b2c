import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** The Console 404, drawn without a browser: the guess, the five destinations and every non-ASCII mark come out as real characters. */

const path = vi.hoisted(() => ({ value: "/dashboard/studio/library" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.value }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1", name: "Kochi" }, businesses: [], switchBusiness: async () => undefined }) }));
vi.mock("@/components/support/report-this-button", () => ({ ReportThisButton: () => <button>Report</button> }));

const { DashboardNotFoundBody: NotFound } = await import("@/components/dashboard/not-found-body");

describe("Console 404", () => {
  it("draws the guess for a moved page, with the real arrow, and the search line with a real ellipsis", () => {
    path.value = "/dashboard/studio/library";
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("Were you looking for this?");
    expect(html).toContain("Drive › Made in Studio");
    expect(html).toContain("Search pages, products, posts…");
    expect(html).toContain('href="/dashboard/drive?filter=studio"');
    expect(html).not.toMatch(/â€|Â|\uFFFD/);
  });

  it("draws the five destinations and the report line for a link it cannot guess", () => {
    path.value = "/dashboard/zzzzzzzz";
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).not.toContain("Were you looking for this?");
    expect(html.match(/href="\/dashboard\//g)!.length).toBe(5);
    expect(html).toContain("Report");
  });

  it("the sources hold valid UTF-8 and no double-encoded mark", () => {
    for (const f of ["../../../components/dashboard/not-found-body.tsx", "./not-found.tsx", "../../../lib/dashboard-not-found.ts", "../../../lib/drive/tab-copy.ts", "../../../components/brand-kit/brand-kit-view.tsx"]) {
      const bytes = readFileSync(new URL(f, import.meta.url));
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      expect(text, f).not.toMatch(/â€|Â|\uFFFD/);
    }
  });
});
