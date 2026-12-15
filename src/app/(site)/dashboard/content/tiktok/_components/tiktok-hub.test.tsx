// @vitest-environment jsdom
/**
 * The TikTok page, driven as a person sees it: hidden unless the api says the row is available, the account and its posts when it is, and the
 * status of each post in words (never "Published" for a post TikTok has not taken).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

class FakeApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
const h = vi.hoisted(() => ({ integrationsFail: false, integrations: [] as unknown[], creatorInfo: vi.fn(), insights: vi.fn(), listItems: vi.fn(), search: "" }));
vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(async () => {
      if (h.integrationsFail) throw new Error("offline");
      return { integrations: h.integrations };
    }),
  },
  ApiError: FakeApiError,
  API_BASE_URL: "https://api.example",
}));
vi.mock("@/lib/api/tiktok-content", () => ({ tiktokContentApi: { creatorInfo: h.creatorInfo, insights: h.insights } }));
vi.mock("@/lib/scheduler/client", () => ({ scheduler: { listItems: h.listItems } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search) }));
// The sheets are lazy in the page; here they are stood in for by markers, they have their own tests.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    const name = String(loader).includes("new-post") ? "new" : "post";
    return ({ item, open }: { item?: { _id: string } | null; open?: boolean }) =>
      name === "post" ? (item ? <div data-sheet="post" data-item={item._id} /> : null) : open ? <div data-sheet="new" /> : null;
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({
    formatDate: (d: Date) => d.toISOString().slice(0, 10),
    formatDateTime: (d: string) => String(d),
    formatNumber: (n: number) => String(n),
  }),
}));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));

const { TikTokHub } = await import("./tiktok-hub");
const { TikTokResults } = await import("@/components/tiktok/tiktok-results");
const { channelLinks, connectionsByProvider } = await import("../../create/channel-links");
const { CHANNELS } = await import("../../channels.config");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AVAILABLE = { provider: "tiktok", availability: "available", connected: true, status: "active" };
const CREATOR = {
  nickname: "Acme Bakes",
  avatarUrl: null,
  privacyLevelOptions: ["PUBLIC_TO_EVERYONE"],
  commentDisabled: false,
  duetDisabled: false,
  stitchDisabled: false,
};
const item = (over: Record<string, unknown> = {}) => ({
  _id: "i1",
  channel: "tiktok",
  status: "queued",
  createdAt: "2026-11-23T10:00:00.000Z",
  payload: { text: "Fresh loaves today", mediaUrls: ["https://cdn/v.mp4"] },
  ...over,
});

const INSIGHTS = {
  account: { username: "acmebakes", followerCount: 12, followingCount: 3, likesCount: 40, videoCount: 2 },
  videos: [
    { id: "7714300039291553806", title: "Fresh loaves today", createTime: 1796124288, shareUrl: "https://www.tiktok.com/@acmebakes/video/7714300039291553806", viewCount: 41, likeCount: 5, commentCount: 1, shareCount: 0 },
  ],
  missingScopes: [],
  readAt: "2026-12-01T12:00:00.000Z",
};

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const buttons = () => [...host.querySelectorAll("button")];

async function mount(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  });
  // the page reads in steps (integrations, then the account, then the posts): let each settle
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

beforeEach(() => {
  h.integrations = [AVAILABLE];
  h.search = "";
  h.integrationsFail = false;
  h.creatorInfo.mockReset().mockResolvedValue(CREATOR);
  h.listItems.mockReset().mockResolvedValue({ items: [] });
  h.insights.mockReset().mockResolvedValue(INSIGHTS);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("TikTok is hidden unless the row is available", () => {
  it("an org whose tiktok row is coming_soon sees the coming-soon message and nothing is read from TikTok", async () => {
    h.integrations = [{ provider: "tiktok", availability: "coming_soon" }];
    await mount(<TikTokHub />);
    expect(text()).toContain("TikTok is coming soon");
    expect(h.creatorInfo).not.toHaveBeenCalled();
    expect(h.listItems).not.toHaveBeenCalled();
  });

  it("Create does not link to TikTok for a connection that is not available, and does for one that is", () => {
    const tiktok = CHANNELS.find((c) => c.slug === "tiktok")!;
    const off = channelLinks([tiktok], connectionsByProvider([{ ...AVAILABLE, availability: "coming_soon" }]));
    expect(off).toEqual([]);
    const on = channelLinks([tiktok], connectionsByProvider([AVAILABLE]));
    expect(on.map((l) => l.href)).toEqual(["/dashboard/content/tiktok"]);
  });

  it("Results draws nothing for an org without TikTok, even if the scheduler holds a row", async () => {
    h.integrations = [{ provider: "tiktok", availability: "coming_soon" }];
    h.listItems.mockResolvedValue({ items: [item()] });
    await mount(<TikTokResults />);
    expect(text()).toBe("");
  });
});

describe("TikTok page", () => {
  it("shows the connected account and the empty state", async () => {
    await mount(<TikTokHub />);
    expect(text()).toContain("Acme Bakes");
    expect(text()).toContain("No TikTok posts yet");
    expect(text()).toContain("Posting to TikTok opens once TikTok approves Peakhour");
  });

  it("shows the notice while the api says publishing is off, and when an older api says nothing", async () => {
    h.creatorInfo.mockResolvedValue({ ...CREATOR, publishing: false });
    await mount(<TikTokHub />);
    expect(text()).toContain("Posting to TikTok opens once TikTok approves Peakhour");
  });

  it("shows no notice once the api says publishing is on", async () => {
    h.creatorInfo.mockResolvedValue({ ...CREATOR, publishing: true });
    await mount(<TikTokHub />);
    expect(text()).toContain("Acme Bakes");
    expect(text()).not.toContain("Posting to TikTok opens once");
  });

  it("an item with no choices reads Approved and offers Post to TikTok, which opens the sheet", async () => {
    h.listItems.mockResolvedValue({ items: [item()] });
    await mount(<TikTokHub />);
    expect(host.querySelector('[data-testid="tiktok-status"]')?.textContent).toBe("Approved. Choose how it posts.");
    await act(async () => {
      buttons().find((b) => b.textContent === "Post to TikTok")!.click();
    });
    expect(document.body.querySelector('[data-sheet="post"]')?.getAttribute("data-item")).toBe("i1");
  });

  it("an item parked as tiktok_coming_soon reads Waiting for TikTok approval, with no button, here and in Results", async () => {
    h.listItems.mockResolvedValue({ items: [item({ status: "needs_action", attempts: [{ errorCode: "tiktok_coming_soon" }] })] });
    await mount(<TikTokHub />);
    expect(host.querySelector('[data-testid="tiktok-status"]')?.textContent).toBe("Waiting for TikTok approval");
    expect(buttons().some((b) => b.textContent === "Post to TikTok" || b.textContent === "Open")).toBe(false);
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(<TikTokResults />);
    expect(host.querySelector('[data-testid="tiktok-status"]')?.textContent).toBe("Waiting for TikTok approval");
    expect(text()).not.toMatch(/published/i);
  });

  it("tiktok_privacy_required reads Choose who can watch it, with Open, which opens the sheet", async () => {
    h.listItems.mockResolvedValue({ items: [item({ status: "needs_action", attempts: [{ errorCode: "tiktok_privacy_required" }] })] });
    await mount(<TikTokHub />);
    expect(host.querySelector('[data-testid="tiktok-status"]')?.textContent).toBe("Choose who can watch it");
    await act(async () => {
      buttons().find((b) => b.textContent === "Open")!.click();
    });
    expect(document.body.querySelector('[data-sheet="post"]')?.getAttribute("data-item")).toBe("i1");
  });

  it("sending and retrying items offer no Post", async () => {
    h.listItems.mockResolvedValue({ items: [item({ _id: "a", status: "in_flight" }), item({ _id: "b", status: "awaiting_retry" })] });
    await mount(<TikTokHub />);
    expect([...host.querySelectorAll('[data-testid="tiktok-status"]')].map((e) => e.textContent)).toEqual(["Sending…", "Retrying"]);
    expect(buttons().some((b) => b.textContent === "Post to TikTok")).toBe(false);
  });

  it("a failed integrations read shows an error with Try again, never coming soon", async () => {
    h.integrationsFail = true;
    await mount(<TikTokHub />);
    expect(text()).toContain("We could not check TikTok");
    expect(text()).not.toContain("coming soon");
    expect(buttons().some((b) => b.textContent === "Try again")).toBe(true);
  });

  it("a saved item reads Saved, sending soon, with Edit and no Post", async () => {
    h.listItems.mockResolvedValue({ items: [item({ payload: { text: "x", channelOptions: { mediaType: "video", privacyLevel: "SELF_ONLY" } } })] });
    await mount(<TikTokHub />);
    expect(host.querySelector('[data-testid="tiktok-status"]')?.textContent).toBe("Saved. Sending soon.");
    expect(buttons().some((b) => b.textContent === "Post to TikTok")).toBe(false);
    expect(buttons().some((b) => b.textContent === "Edit")).toBe(true);
  });

  it("follows a second ?post= while the page is open: opens the sheet for an item with an action, outlines a waiting one", async () => {
    const waiting = item({ _id: "w1", status: "needs_action", attempts: [{ errorCode: "tiktok_coming_soon" }] });
    h.listItems.mockResolvedValue({ items: [item({ _id: "a1" }), waiting] });
    h.search = "post=a1";
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = (
      <QueryClientProvider client={client}>
        <TikTokHub />
      </QueryClientProvider>
    );
    await act(async () => {
      root.render(ui);
    });
    for (let i = 0; i < 6; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(document.body.querySelector('[data-sheet="post"]')?.getAttribute("data-item")).toBe("a1");
    // client-side navigation to another link (the same mounted page re-renders with a new param)
    h.search = "post=w1";
    await act(async () => {
      root.render(<QueryClientProvider client={client}><TikTokHub /></QueryClientProvider>);
    });
    for (let i = 0; i < 3; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(host.querySelector("#tiktok-item-w1")?.getAttribute("data-highlighted")).toBe("true");
    expect(host.querySelector("#tiktok-item-a1")?.getAttribute("data-highlighted")).toBeNull();
  });

  it("opens the post sheet on ?post=<id> from Needs your OK", async () => {
    h.search = "post=i1";
    h.listItems.mockResolvedValue({ items: [item()] });
    await mount(<TikTokHub />);
    expect(document.body.querySelector('[data-sheet="post"]')?.getAttribute("data-item")).toBe("i1");
  });

  it("not connected offers Connect, expired offers Reconnect, an outage a plain retry", async () => {
    h.creatorInfo.mockRejectedValue(new FakeApiError("NOT_CONNECTED", "x", 409));
    await mount(<TikTokHub />);
    expect(host.querySelector("a")?.textContent).toBe("Connect TikTok");

    await act(async () => root.unmount());
    root = createRoot(host);
    h.creatorInfo.mockRejectedValue(new FakeApiError("NEEDS_REAUTH", "x", 409));
    await mount(<TikTokHub />);
    expect(host.querySelector("a")?.textContent).toBe("Reconnect TikTok");

    await act(async () => root.unmount());
    root = createRoot(host);
    h.creatorInfo.mockRejectedValue(new FakeApiError("TIKTOK_UNAVAILABLE", "x", 503));
    await mount(<TikTokHub />);
    expect(text()).toContain("We could not reach TikTok");
    expect(host.querySelector("a")).toBeNull();
    expect(buttons().some((b) => b.textContent === "Try again")).toBe(true);
  });
});

describe("TikTok numbers on Results", () => {
  it("shows the account's followers, following, likes and videos, and each video's views, likes, comments and shares", async () => {
    await mount(<TikTokResults />);
    expect(host.querySelector('[data-testid="tiktok-stat-followers"]')?.textContent).toBe("12");
    expect(host.querySelector('[data-testid="tiktok-stat-following"]')?.textContent).toBe("3");
    expect(host.querySelector('[data-testid="tiktok-stat-likes"]')?.textContent).toBe("40");
    expect(host.querySelector('[data-testid="tiktok-stat-videos"]')?.textContent).toBe("2");
    const row = host.querySelector('[data-testid="tiktok-video-row"]')!;
    expect([...row.querySelectorAll("td")].slice(1).map((td) => td.textContent)).toEqual(["41", "5", "1", "0"]);
    expect(row.querySelector("a")?.getAttribute("href")).toBe("https://www.tiktok.com/@acmebakes/video/7714300039291553806");
    expect(text()).toContain("@acmebakes");
  });

  it("shows a dash, never 0, for a count TikTok did not send", async () => {
    h.insights.mockResolvedValue({ ...INSIGHTS, account: { followerCount: 7 }, videos: [{ id: "1", title: "x" }] });
    await mount(<TikTokResults />);
    expect(host.querySelector('[data-testid="tiktok-stat-likes"]')?.textContent).toBe("–");
    const row = host.querySelector('[data-testid="tiktok-video-row"]')!;
    expect([...row.querySelectorAll("td")].slice(1).map((td) => td.textContent)).toEqual(["–", "–", "–", "–"]);
  });

  it("a connection made before these permissions asks for a reconnect, with no numbers", async () => {
    h.insights.mockResolvedValue({ account: null, videos: [], missingScopes: ["user.info.stats", "video.list"], readAt: null });
    await mount(<TikTokResults />);
    expect(host.querySelector('[data-testid="tiktok-insights-reconnect"]')).not.toBeNull();
    expect(text()).toContain("Reconnect TikTok to see your numbers");
    expect(host.querySelector('[data-testid="tiktok-stat-followers"]')).toBeNull();
  });

  it("NEEDS_REAUTH asks for a reconnect too", async () => {
    h.insights.mockRejectedValue(new FakeApiError("NEEDS_REAUTH", "reconnect", 409));
    await mount(<TikTokResults />);
    expect(host.querySelector('[data-testid="tiktok-insights-reconnect"]')).not.toBeNull();
  });

  it("no videos listed: says why, in words", async () => {
    h.insights.mockResolvedValue({ ...INSIGHTS, videos: [] });
    await mount(<TikTokResults />);
    expect(host.querySelector('[data-testid="tiktok-videos-empty"]')?.textContent).toMatch(/Only me may not be listed/);
  });

  it("not connected and no posts: Results draws nothing", async () => {
    h.insights.mockRejectedValue(new FakeApiError("NOT_CONNECTED", "no", 409));
    await mount(<TikTokResults />);
    expect(text()).toBe("");
  });

  it("a failed read offers Try again, which reads again", async () => {
    h.insights.mockRejectedValueOnce(new FakeApiError("TIKTOK_UNAVAILABLE", "down", 502));
    await mount(<TikTokResults />);
    expect(text()).toContain("We could not load your TikTok numbers just now.");
    await act(async () => {
      buttons().find((b) => b.textContent === "Try again")!.click();
    });
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
    }
    expect(h.insights).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-testid="tiktok-stat-followers"]')?.textContent).toBe("12");
  });
});
