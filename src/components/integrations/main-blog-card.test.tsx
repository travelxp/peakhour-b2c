// @vitest-environment jsdom
/** "Main blog" in Connected accounts (L-6): shown only with two blogs or a lost choice; owners and admins save; a failed read says so and retries. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MainBlogOverview } from "@/lib/api/main-blog";
import { mayHaveTwoBlogs } from "@/lib/main-blog-ticks";

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get, put: h.put }, API_BASE_URL: "https://api.example" }));
vi.mock("@/providers/auth-provider", () => {
  const auth = () => ({ business: { _id: "biz-1", name: "Marigold Home" } });
  return { useAuth: auth, useOptionalAuth: auth };
});

const { MainBlogCard } = await import("./main-blog-card");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Radix measures its radios.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

const wp = { connectionId: "a".repeat(24), channel: "wordpress", name: "Marigold Journal", address: "journal.example.com", articles: 148, connected: true };
const shop = { connectionId: "b".repeat(24), channel: "shopify", name: "News", address: "example.com/blogs/news", articles: null, connected: true };
const overview = (over: Partial<MainBlogOverview> = {}): MainBlogOverview => ({ blogs: [wp, shop], mainBlog: null, canChoose: true, ...over });

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  h.get.mockReset();
  h.put.mockReset();
});
const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
async function mount(expectTwo = true, mayBeTwo?: boolean) {
  const client = new QueryClient();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<QueryClientProvider client={client}><MainBlogCard connections="shopify,wordpress" expectTwo={expectTwo} mayBeTwo={mayBeTwo} /></QueryClientProvider>));
  await settle();
  return client;
}
const save = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Save") as HTMLButtonElement | undefined;
const radios = () => [...host.querySelectorAll('[role="radio"]')] as HTMLButtonElement[];

describe("MainBlogCard", () => {
  it("shows both blogs, nothing chosen, Save off; a pick is saved", async () => {
    h.get.mockResolvedValue(overview());
    h.put.mockResolvedValue(overview());
    await mount();
    expect(host.textContent).toContain("Marigold Home has two blogs.");
    expect(host.textContent).toContain("journal.example.com, 148 articles");
    expect(host.textContent).not.toContain("0 articles");
    expect(host.textContent).toContain("Until you choose");
    expect(save()!.disabled).toBe(true);
    await act(async () => radios()[1].click());
    expect(save()!.disabled).toBe(false);
    await act(async () => save()!.click());
    await settle();
    expect(h.put).toHaveBeenCalledWith("/v1/content/main-blog", { connectionId: shop.connectionId });
  });

  it("shows the saved choice", async () => {
    h.get.mockResolvedValue(overview({ mainBlog: { connectionId: wp.connectionId, channel: "wordpress", name: wp.name, connected: true } }));
    await mount();
    expect(radios()[0].getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).toContain("Articles already published stay where they are.");
  });

  it("renders nothing for one blog", async () => {
    h.get.mockResolvedValue(overview({ blogs: [wp] }));
    await mount();
    expect(host.innerHTML).toBe("");
  });

  it("stays, and says so, when the chosen blog is disconnected and one is left", async () => {
    h.get.mockResolvedValue(overview({ blogs: [shop], mainBlog: { connectionId: wp.connectionId, channel: "wordpress", name: wp.name, connected: false } }));
    await mount();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("cannot publish to your main blog, Marigold Journal, right now.");
    expect(save()!.disabled).toBe(true);
  });

  it("is read-only for someone who is not an owner or admin", async () => {
    h.get.mockResolvedValue(overview({ canChoose: false }));
    await mount();
    expect(save()).toBeUndefined();
    expect(radios().every((r) => r.disabled)).toBe(true);
  });

  it("a failed read says so and asks again", async () => {
    h.get.mockRejectedValue(new Error("down"));
    await mount();
    expect(host.textContent).toContain("Your main blog could not be read.");
    h.get.mockResolvedValue(overview());
    await act(async () => ([...host.querySelectorAll("button")].find((b) => b.textContent === "Try again") as HTMLButtonElement).click());
    await settle();
    expect(host.textContent).toContain("Marigold Home has two blogs.");
  });

  it("an api without this feature (404) shows nothing", async () => {
    h.get.mockRejectedValue(Object.assign(new Error("Not found"), { status: 404 }));
    await mount();
    expect(host.innerHTML).toBe("");
  });

  it("a failed read is said where there may be two blogs, although only one app is connected (two WordPress sites, or one to reconnect)", async () => {
    h.get.mockRejectedValue(new Error("down"));
    await mount(false, true);
    expect(host.textContent).toContain("Your main blog could not be read.");
    expect(host.textContent).toContain("Try again");
    expect(mayHaveTwoBlogs([{ provider: "wordpress", status: "active" }])).toBe(true);
    expect(mayHaveTwoBlogs([{ provider: "shopify", status: "active" }, { provider: "wordpress", status: "needs_reauth" }])).toBe(true);
    expect(mayHaveTwoBlogs([{ provider: "shopify", status: "active" }, { provider: "wordpress" }])).toBe(false);
  });

  it("a failed read says nothing to a business not known to have two blogs", async () => {
    h.get.mockRejectedValue(new Error("down"));
    await mount(false);
    expect(host.innerHTML).toBe("");
  });

  it("drops the pick after a save: another admin's later choice shows, and the saved answer is not read again", async () => {
    const chosen = (b: { connectionId: string; channel: string; name: string }) => overview({ mainBlog: { connectionId: b.connectionId, channel: b.channel, name: b.name, connected: true } });
    h.get.mockResolvedValue(overview());
    h.put.mockResolvedValue(chosen(wp));
    const client = await mount();
    await act(async () => radios()[0].click());
    h.get.mockRejectedValue(new Error("down"));
    await act(async () => save()!.click());
    await settle();
    expect(radios()[0].getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).not.toContain("could not");
    expect(h.get).toHaveBeenCalledTimes(1);
    h.get.mockResolvedValue(chosen(shop));
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    expect(radios()[1].getAttribute("aria-checked")).toBe("true");
  });

  it("with two sites of one kind, leaves out the sentences that say a site can be picked at publish", async () => {
    h.get.mockResolvedValue(overview({ blogs: [wp, { ...wp, connectionId: "c".repeat(24), name: "Second" }] }));
    await mount();
    expect(host.textContent).toContain("Marigold Home has two blogs.");
    expect(host.textContent).not.toContain("when you publish");
    expect(host.textContent).not.toContain("Until you choose");
  });

  it("a lost main blog with no blog left has no empty list and no Save", async () => {
    h.get.mockResolvedValue(overview({ blogs: [], mainBlog: { connectionId: wp.connectionId, channel: "wordpress", name: wp.name, connected: false } }));
    await mount();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("Reconnect it.");
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(save()).toBeUndefined();
  });
});
