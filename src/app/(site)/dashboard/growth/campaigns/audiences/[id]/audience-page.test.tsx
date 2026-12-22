// @vitest-environment jsdom
/**
 * GR: one audience, in the new design. Four channel lines to compare, who they are (with Change… for editors), how it has done, what changed.
 * The page's own states (loading, not found, pick a business, failed) are different pages, and a viewer reads everything and changes nothing.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ getSet: vi.fn(), getResolution: vi.fn(), role: { value: "owner" } }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => <a href={href} {...rest}>{children as never}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ business: { _id: "b1" }, user: { _id: "u1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role.value }] }),
}));
vi.mock("@/lib/api/audiences", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/audiences")>();
  return { ...actual, audienceLibraryApi: { ...actual.audienceLibraryApi, getSet: h.getSet, getResolution: h.getResolution } };
});

const { ApiError } = await import("@/lib/api");
const { default: Page } = await import("./page");

const SET = {
  id: "s1", name: "HR and admin managers, Kochi and Bengaluru", source: "generated", status: "proposed", createdAt: "2026-11-08T09:00:00Z",
  explanation: "People who choose staff gifts at companies of 50 or more.",
  hypothesis: { attributes: [{ attribute: "job_function", variant: "current", values: ["HR", "Admin"] }, { attribute: "company_size", variant: "any", values: ["50 people or more"] }], rationale: "HR teams usually choose staff gifts." },
  userEdits: [{ at: "2026-11-10T09:00:00Z", byUserId: "u1", attribute: "company_size", from: ["any"], to: ["50 people or more"] }],
  channels: [{ platform: "linkedin", stale: false, rematerialisable: true, reachSupported: true, reachValue: 48000, belowFloor: false, droppedAttributes: 0, resolvedAt: "2026-12-01T09:00:00Z" }],
};

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  (globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = () => undefined;
});
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.getSet.mockReset();
  h.getResolution.mockReset();
  h.getSet.mockResolvedValue({ set: SET });
  h.getResolution.mockResolvedValue({ platform: "linkedin", available: true, from: "cache", stale: false, rematerialisable: true, resolution: { resolvedAt: "2026-12-01T09:00:00Z", reach: { supported: true, value: 48000 }, basis: [{ attribute: "job_function", values: ["HR"] }] }, gaps: [] });
  h.role.value = "owner";
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}><Suspense fallback={null}><Page params={Promise.resolve({ id: "s1" })} /></Suspense></QueryClientProvider>);
  });
  await settle();
}
const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("the audience page", () => {
  it("opens on the four channels, the one asked on open (nothing stale) and three not checked", async () => {
    await mount();
    const rows = [...container.querySelectorAll("[data-platform]")].map((r) => r.getAttribute("data-platform"));
    expect(rows).toEqual(["linkedin", "meta", "google_ads", "x"]);
    expect(container.textContent).toContain("LinkedIn · 48,000 people");
    expect(container.textContent).toContain("Good fit");
    expect(container.textContent).toContain("Instagram and Facebook · not checked");
    expect(container.textContent).toContain("checking spends no ad budget");
    // only the channel with a current answer was asked on open: asking the others would spend metered calls
    expect(h.getResolution).toHaveBeenCalledTimes(1);
    expect(h.getResolution).toHaveBeenCalledWith("s1", "linkedin");
  });

  it("shows who they are with the part you changed marked, and what changed", async () => {
    await mount();
    expect(container.textContent).toContain("Job function");
    expect(container.textContent).toContain("You changed this");
    expect(container.textContent).toContain("You changed company size from “any” to “50 people or more”");
    expect(container.textContent).toContain("No campaign has used it yet.");
    expect(container.textContent).toContain("Why these people:");
    expect(container.querySelector('a[href="/dashboard/growth/campaigns/new?audience=s1"]')?.textContent).toBe("Use in a campaign");
  });

  it("an editor can Check and Change; a viewer can do neither and still reads everything", async () => {
    await mount();
    expect(button("Change…")).toBeTruthy();
    expect(button("Check")).toBeTruthy();
    act(() => root.unmount());
    root = createRoot(container);
    h.role.value = "viewer";
    await mount();
    expect(button("Change…")).toBeUndefined();
    expect(button("Check")).toBeUndefined();
    expect(button("Check again")).toBeUndefined();
    expect(container.textContent).toContain("LinkedIn · 48,000 people");
  });

  it("disables Use in a campaign, with a hint, while no channel has the audience", async () => {
    h.getSet.mockResolvedValue({ set: { ...SET, channels: [] } });
    await mount();
    expect(container.querySelector('a[href^="/dashboard/growth/campaigns/new"]')).toBeNull();
    expect(button("Use in a campaign")?.hasAttribute("disabled")).toBe(true);
    expect(container.textContent).toContain("Check it on a channel first.");
  });

  it("not found, pick a business and failed are three different pages, none of them 'nothing here'", async () => {
    h.getSet.mockRejectedValue(new ApiError("NOT_FOUND", "x", 404));
    await mount();
    expect(container.textContent).toContain("We couldn't find this audience");
    act(() => root.unmount());
    root = createRoot(container);
    h.getSet.mockRejectedValue(new ApiError("FORBIDDEN", "x", 403));
    await mount();
    expect(container.textContent).toContain("Pick a business first");
    act(() => root.unmount());
    root = createRoot(container);
    h.getSet.mockRejectedValue(new Error("boom"));
    await mount();
    expect(container.textContent).toContain("Try again");
    expect(container.textContent).not.toContain("Who they are");
  });

  it("an audience read off a campaign says so and has nothing to change", async () => {
    h.getSet.mockResolvedValue({ set: { ...SET, source: "imported", hypothesis: undefined, userEdits: undefined, channels: [] } });
    await mount();
    expect(container.textContent).toContain("Read from a campaign you ran");
    expect(button("Change…")).toBeUndefined();
    // nothing a channel could be re-asked from: no Check button either
    expect(button("Check")).toBeUndefined();
  });
});
