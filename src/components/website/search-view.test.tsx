import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Website › Google search when Search Console is connected but no site is chosen (SF14 #7, b2c#949 ported from the old insights page):
 * the verified sites are offered with "Use this site"; with no verified site the page says so.
 * WHAT THIS CANNOT PROVE: a click (static markup, no effect runs); the PUT body is covered by chooseGscSiteBody in website-console.test.ts.
 */

vi.mock("sonner", () => ({ toast: { success: () => undefined, error: () => undefined } }));
vi.mock("@/lib/api", () => ({ api: { get: async () => { throw new Error("no network in this test"); }, put: async () => undefined, post: async () => undefined } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: () => undefined }), usePathname: () => "/dashboard/website/search" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1", name: "Shop" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "editor" }] }), useOptionalAuth: () => ({ business: { _id: "b1", name: "Shop" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "editor" }] }) }));
vi.mock("@/providers/ask-context-provider", () => ({ useSetAskEntityIds: () => undefined }));

const { SearchView } = await import("@/components/website/search-view");

function render(sites: Array<{ siteUrl: string; permissionLevel: string }> | "not loaded") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(["integration-status", "google_search_console"], { status: "active" });
  if (sites !== "not loaded") qc.setQueryData(["integration-cap", "google_search_console"], { account: { extra: { sites } }, properties: [] });
  for (const days of [7, 14, 28, 56, 90]) qc.setQueryData(["search-insights", "default", days], { connected: true, configured: false, pending: false, actions: [], locked: 0 });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(SearchView)));
}

describe("Google search, connected with no site chosen", () => {
  it("offers each verified site with a Use this site button", () => {
    const html = render([{ siteUrl: "sc-domain:a.example", permissionLevel: "siteOwner" }, { siteUrl: "https://b.example/", permissionLevel: "siteFullUser" }]);
    expect(html).toContain("Connected · choose a site");
    expect(html.match(/Use this site/g)).toHaveLength(2);
    expect(html).toContain("sc-domain:a.example");
    expect(html).not.toContain("Finish setup");
  });
  it("while the verified sites are still loading, it does not claim there are none", () => {
    const html = render("not loaded");
    expect(html).toContain("Loading your verified sites");
    expect(html).not.toContain("No verified site yet");
  });
  it("with no verified site, says so and offers no choice", () => {
    const html = render([]);
    expect(html).toContain("No verified site yet");
    expect(html).not.toContain("Use this site");
  });
});
