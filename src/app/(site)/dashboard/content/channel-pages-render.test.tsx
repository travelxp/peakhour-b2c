// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ChannelPageData, ChannelPageKey, ChannelPost, PostFigures } from "@/lib/api/channel-page";

/**
 * The shared channel page (Content > Channels), rendered for real: one layout for every channel, the number rules (a figure nobody read is a dash
 * and never 0; Threads and TikTok say why there are no numbers), the tags, the links (New post and Reuse open Create with the channel, Boost goes
 * to Growth), and the states (loading, error, not connected, broken login). Only the data reads are stubbed.
 */
let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
  usePathname: () => "/dashboard/content/linkedin",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" } }), useOptionalAuth: () => ({ business: { _id: "biz-1" } }) }));
const h = vi.hoisted(() => ({ read: vi.fn(), integrations: vi.fn(), zone: vi.fn() }));
vi.mock("@/lib/api", async (orig) => {
  const real = await orig<typeof import("@/lib/api")>();
  // only the zone read is answered; any other path fails loudly
  return { ...real, api: { ...real.api, get: (path: string) => (path === "/v1/inbox-desk/team-zone" ? h.zone() : Promise.reject(new Error(`unexpected api.get ${path}`))) } };
});
vi.mock("@/lib/api/channel-page", () => ({ channelPageApi: { read: h.read } }));
vi.mock("@/lib/nav-queries", async (orig) => {
  const real = await orig<typeof import("@/lib/nav-queries")>();
  return { ...real, contentHubIntegrationsQuery: (o: string | undefined, b: string | undefined) => ({ ...real.contentHubIntegrationsQuery(o, b), queryFn: h.integrations }) };
});
vi.mock("@/components/console/trend-chart", () => ({ TrendChart: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} /> }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("./linkedin/_components/learn-voice-button", () => ({ LearnVoiceButton: () => <button type="button">Learn again</button> }));
vi.mock("./linkedin/_components/page-switcher", () => ({ PageSwitcher: () => null }));
vi.mock("./linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: undefined }) }));
vi.mock("@/components/integrations/x-posting-card", () => ({ XPostingCard: () => <div data-testid="x-posting" /> }));

const { ChannelOverviewPage } = await import("@/components/content/channel-overview-page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fig = (over: Partial<PostFigures> = {}): PostFigures => ({ views: null, reach: null, saves: null, clicks: null, likes: null, comments: null, shares: null, ...over });
const post = (over: Partial<ChannelPost> = {}): ChannelPost => ({
  id: "p1", title: "Hampers for your team", text: "Hampers for your team, order by 15 Dec", publishedAt: "2026-11-28T10:00:00.000Z", hasMedia: true, platformPostId: "urn:li:share:1",
  measured: true, figures: fig({ views: 6900, likes: 100, comments: 20, shares: 8 }), tag: null, boostWhy: null, sales: null, origin: "peakhour", ...over,
});
const data = (channel: ChannelPageKey, over: Partial<ChannelPageData> = {}): ChannelPageData => ({
  channel, window: { from: "2026-11-01", to: "2026-11-28" }, numbers: true,
  totals: { now: fig({ views: 58000, likes: 300, comments: 40, shares: 10 }), prev: fig({ views: 50000, likes: 250, comments: 30, shares: 10 }) },
  postCount: 2, measuredCount: 2,
  weekly: [{ weekStart: "2026-11-02", views: 11000, prior: 12000 }, { weekStart: "2026-11-09", views: null, prior: null }, { weekStart: "2026-11-16", views: 15000, prior: 13000 }],
  posts: [post({ tag: "boost", boostWhy: "strong early velocity (6.0 engagement/hr)" }), post({ id: "p2", title: "How we source cardamom", platformPostId: "urn:li:share:2", tag: "best", figures: fig({ views: 21400, likes: 400 }) }), post({ id: "p3", title: "Not read yet post", measured: false, figures: fig(), tag: "low" })],
  totalPosts: 3, mayBeCut: false,
  sales: { now: { orders: 0, money: [] }, prev: null, everCredited: false },
  followers: { latest: 4812, change: 132 },
  whatWorks: [{ kind: "best", text: "Sourcing stories", detail: "Did best of your last 24 posts" }],
  boostSupported: true, boostFailed: false, nextScheduled: { id: "s1", at: "2026-12-03T09:30:00.000Z" }, outside: null, ...over,
});
const connected = (provider: string, over: Record<string, unknown> = {}) => ({ integrations: [{ provider, connected: true, status: "active", ...over }] });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  query = "";
  h.read.mockReset();
  h.integrations.mockReset();
  h.zone.mockReset();
  h.zone.mockResolvedValue({ hoursTimeZone: "Asia/Kolkata", businessTimeZone: "Asia/Kolkata" });
  h.integrations.mockResolvedValue(connected("linkedin_content"));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function mount(channel: ChannelPageKey) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ChannelOverviewPage channel={channel} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const text = () => host.textContent ?? "";
const link = (re: RegExp) => [...host.querySelectorAll("a")].find((a) => re.test(a.textContent ?? ""));

describe("a channel page with numbers", () => {
  it("draws the layout in order: back link, header with New post, waiting line, tiles, chart, posts, what works, closed settings", async () => {
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector("h1")?.textContent).toContain("LinkedIn");
    const order = ["← Content".replace("← ", ""), "Comments on LinkedIn", "Followers", "Views by week", "Posts", "What works here", "LinkedIn settings"].map((s) => text().indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(host.querySelector("details")?.hasAttribute("open")).toBe(false);
    expect(host.querySelector('[role="tab"], [role="tablist"]')).toBeNull();
    expect(text()).not.toMatch(/\bConnected\b(?! accounts)/);
  });

  it("New post opens Create with the channel in its address, and Reuse opens it with that post's words", async () => {
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect(link(/New post/)?.getAttribute("href")).toBe("/dashboard/content/create?channel=linkedin");
    const reuse = host.querySelector('a[href*="text="]')!.getAttribute("href")!;
    expect(reuse).toContain("/dashboard/content/create?channel=linkedin");
    expect(decodeURIComponent(reuse.replace(/\+/g, " "))).toContain("Hampers for your team, order by 15 Dec");
  });

  it("tags a post, gives the boost reason and a Boost link only on a boost post, and never 0 for a post whose results were not read", async () => {
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect(text()).toContain("Worth a boost");
    expect(text()).toContain("strong early velocity (6.0 engagement/hr)");
    expect(text()).toContain("Best this month");
    expect(text()).toContain("Below usual");
    expect([...host.querySelectorAll("a")].filter((a) => /^Boost/.test(a.textContent ?? ""))).toHaveLength(1);
    const unread = [...host.querySelectorAll("tr")].find((r) => /Not read yet post/.test(r.textContent ?? ""))!;
    expect(unread.textContent).not.toMatch(/\b0\b/);
    expect(unread.textContent).toContain("Numbers not read yet");
  });

  it("a Facebook post opens Growth's boost flow with that post", async () => {
    h.integrations.mockResolvedValue(connected("facebook_pages"));
    h.read.mockResolvedValue(data("facebook", { posts: [post({ platformPostId: "123_456", tag: "boost", boostWhy: "steady velocity" })] }));
    await mount("facebook");
    expect(link(/^Boost/)?.getAttribute("href")).toContain("/dashboard/growth/campaigns/new?goal=boost_post&channel=meta&post=123_456");
  });

  it("says there is no Sales column, and no empty tile, where nothing was ever credited", async () => {
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect([...host.querySelectorAll("th")].map((t) => t.textContent)).not.toContain("Sales");
    expect(text()).toContain("Not available yet: no order has come from a Peakhour post link yet");
  });

  it("X has no Followers tile, notes it, and points mentions to Comments filtered to X", async () => {
    h.integrations.mockResolvedValue(connected("x"));
    h.read.mockResolvedValue(data("x", { followers: null }));
    await mount("x");
    expect([...host.querySelectorAll('[data-slot="tile"]')].map((t) => t.textContent)).not.toEqual(expect.arrayContaining([expect.stringContaining("Followers")]));
    expect(text()).toContain("Followers are not shown: Peakhour does not read them from X yet");
    expect(link(/Comments on X/)?.getAttribute("href")).toBe("/dashboard/content/comments?channel=x");
  });

  it("★a post made on X outside Peakhour says views are not read for it (not 'not read yet'); a Peakhour post on X that was not read still says not read yet", async () => {
    h.integrations.mockResolvedValue(connected("x"));
    h.read.mockResolvedValue(
      data("x", {
        posts: [
          post({ id: "px1", title: "Typed on X itself", platformPostId: "5001", origin: "native", measured: false, figures: fig(), figuresNote: "not_read_on_x" }),
          post({ id: "px2", title: "Sent from Peakhour", platformPostId: "5002", measured: false, figures: fig(), figuresNote: null }),
        ],
      }),
    );
    await mount("x");
    const outside = [...host.querySelectorAll("tr")].find((r) => /Typed on X itself/.test(r.textContent ?? ""))!;
    expect(outside.textContent).toContain("Views aren't read for posts made on X");
    expect(outside.textContent).not.toContain("not read yet");
    expect(outside.textContent).not.toMatch(/\b0\b/);
    const ours = [...host.querySelectorAll("tr")].find((r) => /Sent from Peakhour/.test(r.textContent ?? ""))!;
    expect(ours.textContent).toContain("Numbers not read yet");
    expect(ours.textContent).not.toContain("aren't read");
  });
});

describe("XF: an X post made outside Peakhour with figures, and one waiting for them", () => {
  it("shows the figures of a measured outside post like any other, and 'Views are read 2 days after posting' on one still waiting (the choice is on)", async () => {
    h.integrations.mockResolvedValue(connected("x"));
    h.read.mockResolvedValue(
      data("x", {
        posts: [
          post({ id: "px1", title: "Read by the views choice", platformPostId: "5001", origin: "native", measured: true, figures: fig({ views: 1234, likes: 56 }), figuresNote: null }),
          post({ id: "px2", title: "Posted yesterday on X", platformPostId: "5002", origin: "native", measured: false, figures: fig(), figuresNote: "views_after_2_days" }),
        ],
      }),
    );
    await mount("x");
    const read = [...host.querySelectorAll("tr")].find((r) => /Read by the views choice/.test(r.textContent ?? ""))!;
    expect(read.textContent).toContain("1,234");
    expect(read.textContent).not.toContain("aren't read");
    const waiting = [...host.querySelectorAll("tr")].find((r) => /Posted yesterday on X/.test(r.textContent ?? ""))!;
    expect(waiting.textContent).toContain("Views are read 2 days after posting");
    expect(waiting.textContent).not.toContain("aren't read");
    expect(waiting.textContent).not.toContain("not read yet");
  });
});

describe("a channel that gives no numbers", () => {
  it("Threads says why in one line, draws no tiles or chart, keeps the window (its posts are windowed), and lists its posts as not shared yet", async () => {
    h.integrations.mockResolvedValue(connected("threads"));
    h.read.mockResolvedValue(data("threads", { numbers: false, weekly: [], totals: { now: fig(), prev: null }, measuredCount: 0, posts: [post({ measured: false, figures: fig(), tag: null })], followers: null, whatWorks: [], nextScheduled: null }));
    await mount("threads");
    expect(text()).toContain("Threads is not sharing numbers with Peakhour yet");
    expect(host.querySelector('[data-slot="tile"]')).toBeNull();
    expect(host.querySelector('[role="img"]')).toBeNull();
    expect(host.querySelector('[data-slot="window-picker"]')).not.toBeNull();
    expect(text()).toContain("Not shared yet");
    expect(text()).toContain("Peakhour learns what works here once this channel shares numbers");
    expect(link(/Comments on/)).toBeUndefined();
  });
});

describe("states", () => {
  it("shows an error as an error with Try again, never as an empty page", async () => {
    h.read.mockRejectedValue(new Error("down"));
    await mount("linkedin");
    // the page retries once before it says so
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1500));
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/Couldn.t load LinkedIn numbers/);
    expect(text()).not.toContain("No LinkedIn posts");
    expect(link(/Try again/) ?? [...host.querySelectorAll("button")].find((b) => /Try again/.test(b.textContent ?? ""))).toBeTruthy();
  });

  it("a channel that is not connected says so and links to Connected accounts, drawing no numbers", async () => {
    h.integrations.mockResolvedValue({ integrations: [] });
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect(text()).toContain("LinkedIn is not connected");
    expect(link(/Connect LinkedIn/)?.getAttribute("href")).toBe("/dashboard/integrations");
    expect(text()).not.toContain("Views by week");
  });

  it("A3-18: a connected Instagram whose numbers stopped updating says since when and why, in the business's zone, and keeps the page", async () => {
    h.integrations.mockResolvedValue(connected("facebook", { account: { extra: { pages: [{ pageId: "pa", pageName: "Page A", instagramAccountId: "iga" }], selectedPageId: "pa" } }, syncState: { metrics: { instagram: { lastOkAt: "2026-12-12T20:00:00Z", lastFailedAt: "2026-12-20T05:00:00Z", lastError: "the app is rate limited, retrying" } } } }));
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    // 12 Dec 20:00 UTC is already 13 Dec in India: the business's day, not the browser's
    // the machine's locale orders day and month (13 Dec or Dec 13); the DAY is the business's: 13, not the 12th a UTC or US reading would give
    expect(text()).toMatch(/Your Instagram numbers have not updated since (13 Dec|Dec 13): the app is rate limited, retrying\./);
    expect(text()).toContain("Posts");
  });

  it("A3-18: with no good read on record it says when the try failed, never 'not read yet'", async () => {
    h.integrations.mockResolvedValue(connected("facebook", { account: { extra: { pages: [{ pageId: "pa", pageName: "Page A", instagramAccountId: "iga" }], selectedPageId: "pa" } }, syncState: { metrics: { instagram: { lastFailedAt: "2026-12-20T05:00:00Z", lastError: "a permission is missing" } } } }));
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    expect(text()).toMatch(/Your Instagram numbers did not update on (20 Dec|Dec 20): a permission is missing\./);
    expect(text()).not.toContain("not been read");
  });

  const metaRow = (extra: Record<string, unknown> = {}) => connected("facebook", { account: { extra: { pages: [{ pageId: "pa", pageName: "Page A", instagramAccountId: "iga" }], selectedPageId: "pa" } }, syncState: { metrics: { instagram: { lastOkAt: "2026-12-12T20:00:00Z", lastFailedAt: "2026-12-20T05:00:00Z", lastError: "the app is rate limited, retrying" } } }, ...extra });

  it("A3-18: with no known zone (the read failed) the warning still shows, WITHOUT a day, never in India time", async () => {
    h.zone.mockRejectedValue(new Error("down"));
    h.integrations.mockResolvedValue(metaRow());
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    expect(text()).toContain("Your Instagram numbers did not update: the app is rate limited, retrying.");
    expect(text()).not.toContain("update on");
    expect(text()).not.toContain("since");
  });

  it("A3-18: a business with no zone set (the api answers both null) gets the warning without a day, never Kolkata's", async () => {
    h.zone.mockResolvedValue({ hoursTimeZone: null, businessTimeZone: null });
    h.integrations.mockResolvedValue(metaRow());
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    expect(text()).toContain("Your Instagram numbers did not update: the app is rate limited, retrying.");
    expect(text()).not.toContain("update on");
    expect(text()).not.toContain("since");
  });

  it("A3-18: the line is not shown beside the reconnect banner, which already says the login needs renewing", async () => {
    h.integrations.mockResolvedValue(connected("linkedin_content", { connected: false, status: "needs_reauth", syncState: { metrics: { linkedin: { lastFailedAt: "2026-12-20T05:00:00Z", lastError: "the login needs reconnecting" } } } }));
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("needs you to log in again");
    expect(text()).not.toContain("numbers did not update");
  });

  it("A3-18: the merged Meta row the api serves (the posting row's record carried over a newer WhatsApp row) shows the same line", async () => {
    h.integrations.mockResolvedValue(connected("facebook", { account: { extra: { pages: [{ pageId: "pa", pageName: "Page A", instagramAccountId: "iga" }], selectedPageId: "pa", whatsappAccounts: [{ id: "w" }] } }, syncState: { lastOkAt: "2026-12-21T00:00:00Z", metrics: { instagram: { lastOkAt: "2026-12-12T20:00:00Z", lastFailedAt: "2026-12-20T05:00:00Z", lastError: "the app is rate limited, retrying" } } } }));
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    expect(text()).toMatch(/Your Instagram numbers have not updated since (13 Dec|Dec 13): the app is rate limited, retrying\./);
  });

  it("A3-18: nothing is said while the numbers read fine, and another channel's failure is not this channel's", async () => {
    h.integrations.mockResolvedValue(connected("facebook", { account: { extra: { pages: [{ pageId: "pa", pageName: "Page A", instagramAccountId: "iga" }], selectedPageId: "pa" } }, syncState: { metrics: { facebook: { lastOkAt: "2026-12-20T05:00:00Z" }, instagram: { lastFailedAt: "2026-12-20T05:00:00Z", lastError: "a permission is missing" } } } }));
    h.read.mockResolvedValue(data("facebook"));
    await mount("facebook");
    expect(text()).not.toContain("numbers have not");
  });

  it("a broken login says so with Reconnect, and keeps the page", async () => {
    h.integrations.mockResolvedValue(connected("linkedin_content", { connected: false, status: "needs_reauth" }));
    h.read.mockResolvedValue(data("linkedin"));
    await mount("linkedin");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("LinkedIn needs you to log in again");
    expect(link(/Reconnect LinkedIn/)?.getAttribute("href")).toContain("returnFor=linkedin_content");
    expect(text()).toContain("Posts");
  });

  it("a connected Instagram login that cannot post yet says why, in the words Create and Connected accounts use, and keeps the page", async () => {
    h.integrations.mockResolvedValue({
      integrations: [{ provider: "facebook", connected: true, status: "active", account: { extra: { pages: [{ pageId: "pa", pageName: "Page A" }, { pageId: "pb", instagramAccountId: "igb" }], selectedPageId: "pa" } } }],
      metaPublish: { facebook: { canPublish: true }, instagram: { canPublish: false, why: "no_instagram_linked" } },
    });
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Link Instagram to your Page");
    expect(text()).not.toContain("Instagram is not connected");
    expect(link(/Open Connected accounts/)?.getAttribute("href")).toBe("/dashboard/integrations");
    expect(text()).toContain("Posts");
  });

  it("a Pages-less login (WhatsApp or ads only) says 'Connect your Facebook Page' with a link back through Connected accounts, never 'Needs reconnecting'", async () => {
    h.integrations.mockResolvedValue({
      integrations: [{ provider: "facebook", connected: true, status: "active", account: { extra: { pages: [{ pageId: "pa", pageName: "Page A", instagramAccountId: "iga" }], selectedPageId: "pa" } } }],
      metaPublish: { facebook: { canPublish: false, why: "no_pages_login" }, instagram: { canPublish: false, why: "no_pages_login" } },
    });
    h.read.mockResolvedValue(data("instagram"));
    await mount("instagram");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Connect your Facebook Page");
    expect(text()).not.toContain("needs you to log in again");
    expect(link(/Connect your Facebook Page/)?.getAttribute("href")).toContain("/dashboard/integrations?returnTo=");
  });

  it("says when boost suggestions could not be read, instead of showing none", async () => {
    h.read.mockResolvedValue(data("linkedin", { boostFailed: true }));
    await mount("linkedin");
    expect(text()).toContain("Boost suggestions could not be read just now");
  });

  it("a business with no posts in the window is told so", async () => {
    h.read.mockResolvedValue(data("linkedin", { posts: [], totalPosts: 0, postCount: 0, measuredCount: 0, nextScheduled: null }));
    await mount("linkedin");
    expect(text()).toContain("No LinkedIn posts were published in this window");
  });
});

describe("posts made outside Peakhour (lane NP)", () => {
  it("a native row ends its meta with Posted on <app>, and a failed read shows the failure line and not 'no posts'", async () => {
    h.read.mockResolvedValue(data("instagram", { posts: [post({ origin: "native" })], outside: { state: "failed", reason: "throttled", lastOkAt: null } }));
    h.integrations.mockResolvedValue(connected("instagram"));
    await mount("instagram");
    expect(text()).toContain("Posted on Instagram");
    const f = host.querySelector('[data-testid="outside-failure"]')!;
    expect(f.getAttribute("role")).toBe("alert");
    expect(f.textContent).toContain("Couldn't read your Instagram posts.");
  });
  it("★a failed read with outside rows in the table says when it last read, never that they are not listed", async () => {
    h.read.mockResolvedValue(data("instagram", { posts: [post({ origin: "native" })], outside: { state: "failed", reason: "throttled", lastOkAt: "2026-12-12T08:00:00.000Z" } }));
    h.integrations.mockResolvedValue(connected("instagram"));
    await mount("instagram");
    expect(text()).toContain("Last read 12 Dec; newer posts you made yourself are not listed yet.");
    expect(text()).not.toContain("Posts you made on Instagram yourself are not listed");
  });
  it("a failed read with no outside row in the table says the table holds none", async () => {
    h.read.mockResolvedValue(data("instagram", { posts: [post()], outside: { state: "failed", reason: "throttled", lastOkAt: "2026-12-12T08:00:00.000Z" } }));
    h.integrations.mockResolvedValue(connected("instagram"));
    await mount("instagram");
    expect(text()).toContain("Posts you made on Instagram yourself are not listed");
  });
  it("an empty list after a failed read does not claim there were no posts", async () => {
    h.read.mockResolvedValue(data("x", { posts: [], totalPosts: 0, postCount: 0, measuredCount: 0, outside: { state: "failed", reason: "needs_reauth", lastOkAt: null } }));
    h.integrations.mockResolvedValue(connected("x"));
    await mount("x");
    expect(text()).toContain("Couldn't read your X posts.");
    expect(text()).not.toContain("No X posts were published");
    // the failure line stands alone: no second "no posts" line under it
    expect(text()).not.toContain("No posts made with Peakhour were published");
  });
  it("the empty state only says there are no X posts when the read of the outside ones worked", async () => {
    const empty = { posts: [], totalPosts: 0, postCount: 0, measuredCount: 0 };
    for (const [outside, saysPeakhour] of [[{ state: "ok" as const, reason: null, lastOkAt: null }, false], [{ state: "off" as const, reason: null, lastOkAt: null }, true], [{ state: "pending" as const, reason: null, lastOkAt: null }, true], [null, true]] as const) {
      h.read.mockResolvedValue(data("x", { ...empty, outside }));
      h.integrations.mockResolvedValue(connected("x"));
      await mount("x");
      expect(text().includes("No posts made with Peakhour were published in this window.")).toBe(saysPeakhour);
      expect(text().includes("posts you made on X yourself")).toBe(!saysPeakhour);
      await act(async () => root.unmount());
      host.remove();
      host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
    }
  });
  it("no failure line when the read is fine", async () => {
    h.read.mockResolvedValue(data("facebook", { outside: { state: "ok", reason: null, lastOkAt: "2026-12-18T11:00:00.000Z" } }));
    h.integrations.mockResolvedValue(connected("facebook"));
    await mount("facebook");
    expect(host.querySelector('[data-testid="outside-failure"]')).toBeNull();
    expect(text()).not.toContain("Posted on");
  });
});
