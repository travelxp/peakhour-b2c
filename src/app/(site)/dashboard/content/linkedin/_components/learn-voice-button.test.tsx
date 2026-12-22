// @vitest-environment jsdom
/** "Learn my voice again": the price on the button, what a press sends, and what the person is told. Only the api client is a double. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  get: vi.fn<(path: string) => Promise<unknown>>(),
  post: vi.fn<(path: string, body?: unknown) => Promise<unknown>>(),
  auth: { business: { _id: "biz-1" } as { _id: string }, role: "owner" as string },
}));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post } }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ isAuthenticated: true, business: h.auth.business, org: { _id: "org-1" }, orgs: [{ _id: "org-1", role: h.auth.role }] }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { ApiError } = await import("@/lib/api");
const { LearnVoiceButton } = await import("./learn-voice-button");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let qc: QueryClient;
const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const tree = () => (
  <QueryClientProvider client={qc}>
    <LearnVoiceButton />
  </QueryClientProvider>
);
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(tree()));
  await flush();
}
const btn = () => document.body.querySelector("button") as HTMLButtonElement;
const text = () => document.body.textContent ?? "";
async function press() {
  await act(async () => btn().click());
  await flush();
}
const serve = (row?: number) =>
  h.get.mockImplementation(async () => ({ useCases: row === undefined ? [] : [{ useCase: "voice_card_generator", label: "x", pillar: "content", description: null, free: false, creditMultiplier: row }] }));
const LEARNED = { outcome: "learned", version: 2, generatedFrom: 12, lastGeneratedAt: "2026-12-01T00:00:00Z" };

beforeEach(() => {
  h.get.mockReset();
  h.post.mockReset();
  h.auth.business = { _id: "biz-1" };
  h.auth.role = "owner";
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("Learn my voice again", () => {
  it("★price on the button from the rate card", async () => {
    serve(61);
    await mount();
    expect(btn().textContent).toContain("Learn my voice again");
    expect(btn().textContent).toContain("61 Peaks");
  });
  it("★no row: greyed, 'price not set', no request", async () => {
    serve();
    await mount();
    expect(btn().textContent).toContain("price not set");
    expect(btn().disabled).toBe(true);
    await press();
    expect(h.post).not.toHaveBeenCalled();
  });
  it("a viewer cannot press it and is told why", async () => {
    h.auth.role = "viewer";
    serve(50);
    await mount();
    expect(btn().disabled).toBe(true);
    expect(text()).toContain("takes an editor role");
  });
  it("★one POST to the generate route, and the answer says how many posts it learned from", async () => {
    serve(50);
    h.post.mockResolvedValue(LEARNED);
    await mount();
    await press();
    expect(h.post.mock.calls.map((c) => c[0])).toEqual(["/v1/linkedin/content/voice-card/generate"]);
    expect(text()).toContain("from 12 posts");
  });
  it("★a double click while it runs sends one request", async () => {
    serve(50);
    let release: (v: unknown) => void = () => {};
    h.post.mockReturnValue(new Promise((r) => (release = r)));
    await mount();
    await act(async () => {
      btn().click();
      btn().click();
    });
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(btn().disabled).toBe(true);
    expect(btn().textContent).toContain("Learning…");
    await act(async () => release(LEARNED));
    await flush();
    expect(btn().disabled).toBe(false);
  });
  it("★a remount while a run is out does not start a second one", async () => {
    serve(50);
    let release: (v: unknown) => void = () => {};
    h.post.mockReturnValue(new Promise((r) => (release = r)));
    await mount();
    await press();
    await act(async () => root.unmount());
    host.remove();
    await mount();
    expect(btn().disabled).toBe(true);
    await press();
    expect(h.post).toHaveBeenCalledTimes(1);
    await act(async () => release(LEARNED));
    await flush();
    expect(btn().disabled).toBe(false);
  });
  it("★too few posts: says how many, and that nothing was charged", async () => {
    serve(50);
    h.post.mockResolvedValue({ outcome: "too_few_posts", minPosts: 5 });
    await mount();
    await press();
    expect(text()).toContain("Publish at least 5 posts");
    expect(text()).toContain("Nothing was charged");
  });
  it("★low Peaks: paused line with Add Peaks", async () => {
    serve(50);
    h.post.mockRejectedValue(new ApiError("CREDITS_EXHAUSTED", "x", 402));
    await mount();
    await press();
    expect(text()).toContain("your Peaks are low");
    expect(document.body.querySelector('a[href="/dashboard/peaks"]')?.textContent).toBe("Add Peaks");
  });
  it("★a failed run offers Try again with the price still on the button", async () => {
    serve(50);
    h.post.mockRejectedValueOnce(new ApiError("VOICE_CARD_FAILED", "x", 500));
    await mount();
    await press();
    expect(btn().textContent).toContain("Try again");
    expect(btn().textContent).toContain("50 Peaks");
    h.post.mockResolvedValueOnce(LEARNED);
    await press();
    expect(h.post).toHaveBeenCalledTimes(2);
  });
  it("★a business switch drops the old answer", async () => {
    serve(50);
    h.post.mockResolvedValue(LEARNED);
    await mount();
    await press();
    expect(text()).toContain("from 12 posts");
    h.auth.business = { _id: "biz-2" };
    await act(async () => root.render(tree()));
    await flush();
    expect(text()).not.toContain("from 12 posts");
  });
});
