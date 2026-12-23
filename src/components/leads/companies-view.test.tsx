// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  engagers: vi.fn(),
  posts: vi.fn(),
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
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: { engagers: h.engagers, engagerPosts: h.posts } }));

beforeAll(() => { Element.prototype.getAnimations ??= () => []; });
afterEach(() => { document.body.innerHTML = ""; vi.clearAllMocks(); });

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
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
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
