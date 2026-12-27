// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const api = vi.hoisted(() => ({
  listPages: vi.fn(),
  listPagePosts: vi.fn(),
  igMedia: vi.fn(),
  business: { _id: "b1" } as { _id: string } | null,
}));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { listPages: api.listPages, listPagePosts: api.listPagePosts } }));
vi.mock("@/lib/api/meta-content", () => ({ metaContentApi: { igMedia: api.igMedia } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: api.business }) }));
vi.mock("@ui-sdk/react/button", () => ({ Button: ({ children, ...r }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...r}>{children}</button> }));
// A plain list stands in for the select: what matters is the items the row offers and what it reports on a pick.
vi.mock("./setting-editors/parts", () => ({
  ChoiceSelect: ({ items, value, onChange, label }: { items: Array<{ value: string; label: string }>; value: string | null; onChange: (v: string) => void; label: string }) => (
    <ul aria-label={label} data-value={value ?? ""}>{items.map((i) => <li key={i.value}><button type="button" data-post={i.value} onClick={() => onChange(i.value)}>{i.label}</button></li>)}</ul>
  ),
}));

const { MetaPostRow } = await import("./meta-post-row");

let root: Root | undefined;
let host: HTMLElement | undefined;
async function mount(props: Partial<React.ComponentProps<typeof MetaPostRow>> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onChange = vi.fn();
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MetaPostRow facebook instagram onChange={onChange} {...props} /></QueryClientProvider>); });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return onChange;
}
const posts = () => [...host!.querySelectorAll("button[data-post]")] as HTMLButtonElement[];

beforeEach(() => {
  Object.values(api).forEach((f) => typeof f === "function" && (f as ReturnType<typeof vi.fn>).mockReset());
  api.business = { _id: "b1" };
  api.listPages.mockResolvedValue({ pages: [], savedPageId: "555", savedInstagramId: "999" });
  api.listPagePosts.mockResolvedValue({ posts: [{ id: "555_777", message: "Spring window" }, { id: "555_778" }], truncated: false });
  api.igMedia.mockResolvedValue({ media: [{ id: "17900000000000001", caption: "Tea time", mediaType: "IMAGE", timestamp: "2026-11-01T00:00:00Z" }] });
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.replaceChildren(); root = undefined; host = undefined; });

describe("the Facebook and Instagram post picker", () => {
  it("lists the saved Page's posts and the connected Instagram account's posts, each named by its app", async () => {
    await mount();
    expect(api.listPagePosts).toHaveBeenCalledWith("555");
    expect(api.igMedia).toHaveBeenCalledWith("999", 25);
    expect(posts().map((b) => [b.dataset.post, b.textContent])).toEqual([
      ["555_777", "Facebook: Spring window"],
      ["555_778", "Facebook: A post with no text"],
      ["17900000000000001", "Instagram: Tea time"],
    ]);
  });
  it("choosing a post reports its id and a label; Clear gives the plan back its approved ads", async () => {
    const onChange = await mount();
    await act(async () => { posts()[2]!.click(); });
    expect(onChange).toHaveBeenCalledWith({ id: "17900000000000001", label: "Instagram: Tea time" });
    const again = await (async () => { act(() => root?.unmount()); host?.remove(); return mount({ value: { id: "555_777", label: "Facebook: Spring window" } }); })();
    const clear = host!.querySelector('button[aria-label="Use approved ads instead of a post"]') as HTMLButtonElement;
    await act(async () => { clear.click(); });
    expect(again).toHaveBeenCalledWith(undefined);
  });
  it("shows only the app that is switched on", async () => {
    await mount({ instagram: false });
    expect(posts().every((b) => b.textContent!.startsWith("Facebook"))).toBe(true);
    expect(api.igMedia).not.toHaveBeenCalled();
  });
  it("reads nothing, and says what to connect, when no Page is saved for the business", async () => {
    api.listPages.mockResolvedValue({ pages: [], savedPageId: null, savedInstagramId: null });
    await mount();
    expect(api.listPagePosts).not.toHaveBeenCalled();
    expect(api.igMedia).not.toHaveBeenCalled();
    expect(host!.textContent).toContain("Choose your Facebook Page in Connected accounts");
  });
  it("makes no read at all without a business: the lists are the session's business, never a guess", async () => {
    api.business = null;
    await mount();
    expect(api.listPages).not.toHaveBeenCalled();
  });
  it("a post the plan holds that is not in the list (older than the 25 shown) is kept, not dropped", async () => {
    await mount({ value: { id: "555_100", label: "Older post" } });
    expect(posts().map((b) => b.dataset.post)).toContain("555_100");
  });
});

describe("the plan's Where it runs card", () => {
  const CONN = { meta: "connected", google: "absent", linkedin: "absent", x: "absent" } as const;
  async function card(goal: "boost_post" | "orders", extra: Record<string, unknown> = {}) {
    const { WhereCard } = await import("./plan-sections");
    const { draftPlan } = await import("@/lib/api/campaign-plan");
    const plan = { ...draftPlan({ goal, text: "x", budget: 5000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: CONN }), ...extra };
    const update = vi.fn();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><WhereCard plan={plan as never} update={update} money={(n) => `Rs ${n}`} connections={CONN as never} /></QueryClientProvider>); });
    for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    return update;
  }
  it("the Boost a post goal shows the picker, and a pick is saved as the plan's boost_post setting", async () => {
    const update = await card("boost_post");
    expect(host!.textContent).toContain("The Facebook or Instagram post to put money behind");
    await act(async () => { posts()[0]!.click(); });
    expect(update).toHaveBeenCalledWith({ channelSettings: { meta: { boost_post: { id: "555_777", label: "Facebook: Spring window" } } } });
  });
  it("other goals show no post picker", async () => {
    await card("orders");
    expect(host!.textContent).not.toContain("put money behind");
  });
});
