// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  engagers: vi.fn(),
  posts: vi.fn(),
  cities: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/leads/companies", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" }, org: { _id: "org1" } }) }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => ({ zone: "Asia/Kolkata", status: "ready", unset: false, retry: vi.fn() }) }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ days: 28 }) }));
vi.mock("@/hooks/use-leads", () => ({
  useLeadCompanies: () => ({ data: { companies: [] }, isError: false, refetch: vi.fn() }),
  useStartLead: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: { engagers: h.engagers, engagerPosts: h.posts, engagerCities: h.cities } }));

beforeAll(() => { Element.prototype.getAnimations ??= () => []; });
afterEach(() => { document.body.innerHTML = ""; vi.clearAllMocks(); });
beforeEach(() => { h.cities.mockResolvedValue({ cities: [], unreadCount: 0 }); });

const HIVE = "urn:li:organization:9001";
const engagers = {
  engagers: [
    { actorUrn: HIVE, actorType: "org", actorProfile: { displayName: "Hive & Desk Co-working" }, signals: { commentCount: 3, totalReactions: 7, repostCount: 1, mentionCount: 0, lastCommentedAt: "", lastCommentText: "" } },
  ],
  totalComments: 3, distinctActors: 1, lookbackDays: 28,
};

async function render() {
  const { CompaniesView } = await import("./companies-view");
  const el = document.createElement("div");
  document.body.appendChild(el);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => createRoot(el).render(<QueryClientProvider client={qc}><CompaniesView /></QueryClientProvider>));
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return el;
}

describe("Companies: the per-post list in a company's detail", () => {
  it("lists the posts the company engaged with, with the day on the business clock and the counts", async () => {
    h.engagers.mockResolvedValue(engagers);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [{ actorUrn: HIVE, posts: [
      { postUrn: "p1", title: "Christmas hamper unboxing", publishedAt: "2026-11-21T10:00:00Z", engagements: 6, comments: 2, reactions: 4, reposts: 0, mentions: 0, lastAt: "2026-11-22T10:00:00Z" },
      { postUrn: "p2", title: null, publishedAt: null, engagements: 1, comments: 0, reactions: 1, reposts: 0, mentions: 0, lastAt: "2026-11-22T10:00:00Z" },
    ] }] });
    const t = (await render()).textContent ?? "";
    expect(h.posts).toHaveBeenCalledWith({ days: 28 });
    expect(t).toContain("Christmas hamper unboxing");
    expect(t).toContain("LinkedIn · 21 Nov · 6 engagements, 2 comments");
    expect(t).toContain("A post that is no longer in your library");
    expect(t).toContain("LinkedIn · 1 engagement");
  });

  it("says it could not be read, with Try again, when the read fails: never an empty list", async () => {
    h.engagers.mockResolvedValue(engagers);
    h.posts.mockRejectedValue(new Error("boom"));
    const el = await render();
    const t = el.textContent ?? "";
    expect(t).toContain("Couldn't read which posts they engaged with");
    expect(t).not.toContain("No post is listed");
    expect(t).toContain("Hive & Desk Co-working"); // the companies still show
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Try again")).toBe(true);
  });

  it("says plainly when the read worked and the company has no post listed", async () => {
    h.engagers.mockResolvedValue(engagers);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [] });
    const t = (await render()).textContent ?? "";
    expect(t).toContain("No post is listed for them in this window.");
  });
});

const MALABAR = "urn:li:organization:9002";
const SPICE = "urn:li:organization:9003";
const two = {
  engagers: [
    { actorUrn: HIVE, actorType: "org", actorProfile: { displayName: "Hive & Desk Co-working" }, signals: { commentCount: 3, totalReactions: 7, repostCount: 1, mentionCount: 0, lastCommentedAt: "", lastCommentText: "" } },
    { actorUrn: MALABAR, actorType: "org", actorProfile: { displayName: "Hotel Malabar Group" }, signals: { commentCount: 0, totalReactions: 14, repostCount: 0, mentionCount: 0, lastCommentedAt: "", lastCommentText: "" } },
    { actorUrn: SPICE, actorType: "org", actorProfile: { displayName: "Spice Coast Homestays" }, signals: { commentCount: 0, totalReactions: 7, repostCount: 0, mentionCount: 0, lastCommentedAt: "", lastCommentText: "" } },
  ],
  totalComments: 3, distinctActors: 3, lookbackDays: 28,
};
const read = (actorUrn: string, city: string | null) => ({ actorUrn, state: "read", city, country: "IN", readAt: "2026-12-23T00:00:00Z" });
const click = async (el: HTMLElement, label: string) => {
  const b = [...el.querySelectorAll("button")].find((x) => (x.textContent ?? "").startsWith(label));
  expect(b, `button ${label}`).toBeTruthy();
  await act(async () => b!.click());
};

describe("Companies: city chips (LinkedIn's company lookup)", () => {
  it("shows the city and engagements on each row, one chip per city, and a chip filters the list", async () => {
    h.engagers.mockResolvedValue(two);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [] });
    h.cities.mockResolvedValue({ cities: [read(HIVE, "Bengaluru"), read(MALABAR, "Kochi"), read(SPICE, "Kochi")], unreadCount: 0 });
    const el = await render();
    expect(h.cities).toHaveBeenCalledWith([MALABAR, HIVE, SPICE]);
    const t = el.textContent ?? "";
    expect(t).toContain("Kochi · 14 engagements");
    expect(t).toContain("Bengaluru · 11 engagements");
    await click(el, "Kochi");
    const list = el.querySelector('[aria-label="Companies"]')?.textContent ?? "";
    expect(list).toContain("Hotel Malabar Group");
    expect(list).toContain("Spice Coast Homestays");
    expect(list).not.toContain("Hive & Desk");
  });

  it("a city that could not be read says so with Try again, is never 'no city', and has no chip", async () => {
    h.engagers.mockResolvedValue(two);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [] });
    h.cities.mockResolvedValue({ cities: [read(HIVE, "Bengaluru"), { actorUrn: MALABAR, state: "unread" }, { actorUrn: SPICE, state: "unread" }], unreadCount: 2 });
    const el = await render();
    const t = el.textContent ?? "";
    expect(t).toContain("Couldn't read the city of 2 companies.");
    expect(t).toContain("City couldn't be read · 14 engagements");
    expect(t).not.toContain("No city");
    expect(t).toContain("Hive & Desk Co-working"); // the list still shows
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Try again")).toBe(true);
    expect([...el.querySelectorAll("button")].filter((b) => b.getAttribute("aria-pressed") !== null).map((b) => b.textContent)).toEqual(["Not yet a lead3", "Already a lead0", "Bengaluru1"]);
  });

  it("a failed cities read says so with Try again, never empty chips", async () => {
    h.engagers.mockResolvedValue(two);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [] });
    h.cities.mockRejectedValue(new Error("boom"));
    const el = await render();
    expect(el.textContent).toContain("Couldn't read the cities.");
    expect(el.textContent).toContain("Hive & Desk Co-working");
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Try again")).toBe(true);
  });

  it("a Page that lists no city is said plainly, apart from one that could not be read", async () => {
    h.engagers.mockResolvedValue(two);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [] });
    h.cities.mockResolvedValue({ cities: [read(HIVE, null), read(MALABAR, "Kochi"), read(SPICE, "Kochi")], unreadCount: 0 });
    const t = (await render()).textContent ?? "";
    expect(t).toContain("No city on its LinkedIn Page · 11 engagements");
    expect(t).not.toContain("Couldn't read the city");
  });

  it("the detail shows the city on the right, the comments line, and no industry or size", async () => {
    h.engagers.mockResolvedValue(engagers);
    h.posts.mockResolvedValue({ windowDays: 28, companies: [] });
    h.cities.mockResolvedValue({ cities: [read(HIVE, "Bengaluru")], unreadCount: 0 });
    const t = (await render()).textContent ?? "";
    expect(t).toContain("Their comments");
    expect(t).toContain("3 on your posts. Read and reply to them in Comments.");
    expect(t).toContain("Kinds");
    expect(t).not.toMatch(/industry|company size|staff/i);
  });
});
