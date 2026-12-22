import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Website > Web pages: the tabs show their counts, the Published rollup counts live pages for real and says plainly that visits are not counted,
 * and a page's expected gain reads "not enough data" while the api has no number (never a made-up one).
 * WHAT THIS CANNOT PROVE: typing in the search box or pressing a tab (static markup, no effect runs); the filters are tested in the api.
 */

let search = "";
vi.mock("sonner", () => ({ toast: { success: () => undefined, error: () => undefined, info: () => undefined } }));
vi.mock("@/lib/api", () => ({ api: { get: async () => { throw new Error("no network in this test"); }, post: async () => undefined }, ApiError: class extends Error {}, newActionKey: () => "k" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search), useRouter: () => ({ replace: () => undefined }), usePathname: () => "/dashboard/website/pages" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1", name: "Shop" }, isLoading: false }), useOptionalAuth: () => ({ business: { _id: "b1", name: "Shop" } }) }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: () => null, ActionCost: () => null }));
vi.mock("@/components/website/generate-pages-dialog", () => ({ GeneratePagesDialog: () => null }));
vi.mock("@/components/website/template-gallery", () => ({ TemplateGallery: () => null }));

const { WebPagesView, PublishedRollup } = await import("@/components/website/web-pages-view");
const { keepForSameTab } = await import("@/hooks/use-web-pages");

const row = (id: string, extra: Record<string, unknown> = {}) => ({ _id: id, title: `Page ${id}`, webPage: { slug: `for/x/${id}`, locale: "en", kind: "sector", name: `Page ${id}`, ai: { groundingVerified: true } }, updatedAt: "2026-12-20T10:00:00Z", expectedClicks: null, ...extra });

function render(tab: string, data: { counts?: unknown; list?: unknown[] | "error"; check?: string; total?: number; item?: string }) {
  search = [tab ? `tab=${tab}` : "", data.check ? `check=${data.check}` : "", data.item ? `item=${data.item}` : ""].filter(Boolean).join("&");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const t = (tab || "needs-you") as "needs-you";
  if (data.counts) qc.setQueryData(["web-pages", "counts", "", ""], data.counts);
  if (Array.isArray(data.list)) qc.setQueryData(["web-pages", "list", t, "", data.check ?? ""], { pages: [{ rows: data.list, total: data.total ?? data.list.length, skip: 0, limit: 20 }], pageParams: [0] });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(WebPagesView)));
}

describe("Web pages tabs and rollup", () => {
  const counts = { needsYou: 4, published: 12, sentBack: 2, all: 18 };
  it("draws the four tabs with their counts", () => {
    const html = render("", { counts, list: [row("a")] });
    for (const label of ["Needs you", "Published", "Sent back", "All"]) expect(html).toContain(label);
    for (const n of ["4", "12", "2", "18"]) expect(html).toContain(`opacity-70">${n}<`);
  });
  it("counts live pages and does not invent visits, clicks or orders", () => {
    const html = render("", { counts, list: [row("a")] });
    expect(html).toContain("12 pages live");
    expect(html).toContain("not counted yet");
    expect(html).not.toMatch(/\d+ visits/);
  });
  it("a page's expected gain says there is not enough data", () => {
    expect(render("", { counts, list: [row("a")] })).toContain("Expected gain: not enough data yet");
  });
  it("the Sent back tab with nothing in it says what happens next, not an error", () => {
    const html = render("sent-back", { counts, list: [] });
    expect(html).toContain("Nothing sent back");
    expect(html).toContain("Peakhour rewrites it for free");
  });
  it("a published page opens a published detail: its visits line, no Approve, no Send back", () => {
    const html = render("published", { counts, list: [row("p", { publishedAt: "2026-12-21T10:00:00Z", state: "published" })] });
    expect(html).toContain("Visits are not counted yet.");
    expect(html).toMatch(/status-pill[^>]*>Published</);
    expect(html).not.toContain(">Approve<");
    expect(html).not.toContain(">Send back<");
  });
  it("on All, a row with no known state is not shown as Sent back or as waiting", () => {
    const html = render("all", { counts, list: [row("u", { state: null })] });
    expect(html).not.toMatch(/status-pill[^>]*>Sent back</);
    expect(html).not.toMatch(/status-pill[^>]*>Waiting on you</);
    expect(html).not.toContain(">Approve<");
  });
  it("a tab switch never keeps the old tab's rows; a search on the same tab does", () => {
    const prev = { rows: ["old"] };
    expect(keepForSameTab("published", ["web-pages", "list", "needs-you", "", ""], prev)).toBeUndefined();
    expect(keepForSameTab("needs-you", ["web-pages", "list", "needs-you", "ham", ""], prev)).toBe(prev);
    expect(keepForSameTab("all", undefined, prev)).toBeUndefined();
  });
  it("a failed rollup read is the error state with a Try again button, and never a count", () => {
    const html = renderToStaticMarkup(createElement(PublishedRollup, { live: undefined, error: true, onRetry: () => undefined }));
    expect(html).toContain("Try again");
    expect(html).not.toContain("pages live");
  });
  it("with more pages than loaded it says how many are shown and offers Load more", () => {
    const html = render("", { counts, list: [row("a")], total: 45 });
    expect(html).toContain("Showing 1 of 45.");
    expect(html).toContain("Load more");
  });
  it("with everything loaded there is no Load more", () => {
    expect(render("", { counts, list: [row("a")] })).not.toContain("Load more");
  });
  it("a sent-back row whose free rewrite failed shows why on the row itself", () => {
    const html = render("sent-back", { counts, list: [row("s", { state: "sent-back", sourceMetadata: { rejectedReason: "thin", freeRewrite: { status: "failed", reason: "A newer version is already waiting." } } })] });
    expect(html).toContain("We couldn&#x27;t rewrite it: A newer version is already waiting.");
  });
  it("the Needs you tab keeps Approve and Send back", () => {
    const html = render("", { counts, list: [row("a")] });
    expect(html).toContain(">Approve<");
    expect(html).toContain(">Send back<");
  });
  it("a link to a page this list does not hold: further down when more pages exist, hidden when a filter is on, gone only when neither", () => {
    expect(render("all", { counts, list: [row("a")], total: 45, item: "zz" })).toContain("may be further down the list");
    const filteredHtml = render("all", { counts, list: [row("a")], check: "passed", item: "zz" });
    expect(filteredHtml).toContain("may be hidden by your search or filter");
    expect(filteredHtml).not.toContain("gone or not yours");
    expect(render("all", { counts, list: [row("a")], item: "zz" })).toContain("This page is gone or not yours");
    expect(render("all", { counts, list: [row("a")], item: "a" })).not.toContain("gone or not yours");
  });
  it("while counts are loading the tabs have no number and the rollup does not claim zero", () => {
    const html = render("", { list: [row("a")] });
    expect(html).not.toContain("0 pages live");
    expect(html).toContain("Loading published pages");
  });
});
