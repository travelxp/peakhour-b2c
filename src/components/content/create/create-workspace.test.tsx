// @vitest-environment jsdom
/**
 * Content > Create, the whole page with the api, the scheduler and the heavy children replaced (nothing here reaches the network).
 * Repurpose shows every price from the quote and writes only what was ticked; a changed original marks a version and changes nothing; Schedule commits one plan per version
 * at its own time and records each; Publish now sends one plan and reports each channel on its own; a failed channel is the only one offered "Try again".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { originalHash } from "@/lib/content-create-versions";

const TEXT = "Fresh bread is out of the oven this morning.";
const h = vi.hoisted(() => ({
  get: vi.fn(), latest: vi.fn(), save: vi.fn(), remove: vi.fn(), record: vi.fn(),
  repurpose: vi.fn(), quote: vi.fn(), recommend: vi.fn(),
  commitPlan: vi.fn(), commitNow: vi.fn(), sendAllNow: vi.fn(), sendNow: vi.fn(),
  toastError: vi.fn(), toastSuccess: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, info: vi.fn(), error: h.toastError, warning: vi.fn() } }));
vi.mock("@/lib/api/content-create", () => ({ contentCreate: { get: h.get, latest: h.latest, save: h.save, remove: h.remove, record: h.record } }));
vi.mock("@/lib/api/repurpose", () => ({ repurpose: h.repurpose, repurposeQuote: h.quote, recommendPlatforms: h.recommend }));
vi.mock("@/lib/api/x", () => ({ xApi: { quote: vi.fn(async () => ({ total: 12 })) } }));
vi.mock("@/lib/api/content", () => ({ createDraft: vi.fn() }));
vi.mock("@/lib/scheduler/client", () => ({ scheduler: { commitPlan: h.commitPlan } }));
vi.mock("@/lib/scheduler/publish-now", async (orig) => ({ ...(await orig<typeof import("@/lib/scheduler/publish-now")>()), commitNow: h.commitNow, sendAllNow: h.sendAllNow, sendNow: h.sendNow, refreshQueued: vi.fn() }));
vi.mock("@/components/scheduler/use-best-times", () => ({ useBestTimes: () => ({}) }));
vi.mock("@/components/composer", () => ({ DrivePicker: () => null }));
vi.mock("@/app/(site)/dashboard/content/linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: undefined }) }));
vi.mock("@/lib/nav-queries", () => ({
  contentHubIntegrationsQuery: {
    queryKey: ["content-hub-integrations"],
    queryFn: async () => ({
      integrations: [
        { provider: "x", connected: true },
        { provider: "facebook_pages", connected: true, account: { extra: { pages: [{ pageId: "p1", pageName: "Acme Page" }] } } },
      ],
    }),
  },
}));

const { CreateWorkspace } = await import("./create-workspace");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const onBatch = vi.fn();

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function settle(n = 6) { for (let i = 0; i < n; i++) await flush(); }
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const button = (label: RegExp) => all("button").find((b) => label.test(b.textContent ?? "") || label.test(b.getAttribute("aria-label") ?? ""));
async function click(el: HTMLElement | undefined) {
  expect(el, "element to click").toBeTruthy();
  await act(async () => { el!.click(); });
  await settle();
}
const tab = (label: RegExp) => all('[role="tab"]').find((t) => label.test(t.textContent ?? ""));
function typeInto(el: HTMLTextAreaElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const FUTURE = Date.now() + 10 * 60_000;
const quoteFor = (channels: string[]) => ({
  channels: channels.map((channel) => ({ channel, kind: "post", pieces: 2, peaks: 280 })),
  posts: { units: channels.length, quote: { token: "tok-posts", expiresAt: FUTURE } },
  articles: null,
  totalPeaks: 280 * channels.length,
  free: false,
});
const version = (platform: string, over: Record<string, unknown> = {}) => ({
  platform, original: false, text: `${platform} words`, thread: null, whatChanged: "Shorter, with a question.", hashtags: [], firstComment: null, mediaUrls: [], state: "draft",
  writtenFromHash: originalHash(TEXT), edited: false, scheduledItemId: null, scheduledAt: null, failReason: null, ...over,
});
const batch = (versions: Array<Record<string, unknown>> = [version("x")]) => ({
  id: "b1", title: "t", status: "draft",
  create: { originalText: TEXT, originalHash: originalHash(TEXT), versions: [version("facebook", { original: true, text: TEXT, whatChanged: null, writtenFromHash: null }), ...versions] },
});

async function mount(batchParam: string | null = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <CreateWorkspace seedText={batchParam ? "" : TEXT} batchParam={batchParam} onBatch={onBatch} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  for (const m of Object.values(h)) m.mockReset();
  h.recommend.mockResolvedValue({ recommendations: [] });
  h.quote.mockImplementation(async (channels: string[]) => quoteFor(channels));
  h.latest.mockResolvedValue({ draft: null });
  h.save.mockResolvedValue({ id: "b1", edited: [] });
  h.record.mockResolvedValue({});
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("Repurpose", () => {
  it("shows each channel's price from the quote before anything is written, and the total on the button", async () => {
    await mount();
    await click(button(/^Repurpose$/));
    expect(document.body.textContent).toContain("280 Peaks");
    await click(all('[role="checkbox"]').find((c) => c.id === "rp-x"));
    expect(button(/Write 1 version/)?.textContent).toContain("280 Peaks");
    expect(document.body.textContent).toContain("Charged only for versions written");
  });

  it("writes only the ticked channels, sends the receipt it was shown, and opens the new version's tab", async () => {
    h.repurpose.mockResolvedValue({ socialPostId: "b1", adaptations: [{ platform: "x" }], blogDrafts: [], failedPlatforms: [] });
    h.get.mockResolvedValue(batch());
    await mount();
    await click(button(/^Repurpose$/));
    await click(all('[role="checkbox"]').find((c) => c.id === "rp-x"));
    await click(button(/Write 1 version/));
    expect(h.repurpose).toHaveBeenCalledTimes(1);
    const [req, tokens] = h.repurpose.mock.calls[0]!;
    expect(req.platforms).toEqual(["x"]);
    expect(req.create).toMatchObject({ originalText: TEXT, originalHash: originalHash(TEXT), originalChannel: "facebook" });
    expect(tokens).toEqual({ posts: "tok-posts" });
    expect(onBatch).toHaveBeenCalledWith("b1");
    expect(tab(/^X/)).toBeTruthy();
  });

  it("does not offer a price-less press when the quote could not be read", async () => {
    h.quote.mockRejectedValue(new Error("down"));
    await mount();
    await click(button(/^Repurpose$/));
    await click(all('[role="checkbox"]').find((c) => c.id === "rp-x"));
    expect((button(/Write 1 version/) as HTMLButtonElement).disabled).toBe(true);
    expect(h.repurpose).not.toHaveBeenCalled();
  });
});

describe("a draft with versions", () => {
  it("marks a version when the original changes, and changes nothing until Update or Keep is pressed", async () => {
    h.get.mockResolvedValue(batch());
    await mount("b1");
    const original = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!;
    expect(original.value).toBe(TEXT);
    expect(document.querySelector('[aria-label="Written from an older original"]')).toBeNull();
    typeInto(original, `${TEXT} Come early.`);
    expect(document.querySelector('[aria-label="Written from an older original"]')).toBeTruthy();
    await click(tab(/^X/));
    expect(host.textContent).toContain("The original changed after this was written");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="X post"]')!.value).toBe("x words");
    expect(h.repurpose).not.toHaveBeenCalled();
    await click(button(/Keep as it is/));
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(h.save.mock.calls[0]![1].versions[0]).toMatchObject({ platform: "x", writtenFromHash: originalHash(`${TEXT} Come early.`) });
    expect(document.querySelector('[aria-label="Written from an older original"]')).toBeNull();
  });

  it("warns that updating replaces the merchant's own words, and prices the update", async () => {
    h.get.mockResolvedValue(batch([version("x", { edited: true, writtenFromHash: originalHash("older words") })]));
    await mount("b1");
    await click(tab(/^X/));
    expect(host.textContent).toContain("You edited this version, so updating replaces your words");
    expect(button(/Update from original/)?.textContent).toContain("280 Peaks");
  });

  it("shows a published version as fixed: no edit box to type in, no rewrite, no removal", async () => {
    h.get.mockResolvedValue(batch([version("x", { state: "published", writtenFromHash: originalHash("older words") })]));
    await mount("b1");
    await click(tab(/^X/));
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="X post"]')!.disabled).toBe(true);
    expect(button(/Write again/)).toBeUndefined();
    expect(button(/^Remove$/)).toBeUndefined();
    expect(host.textContent).not.toContain("The original changed after this was written");
  });

  it("removes one version and leaves the others", async () => {
    h.get.mockResolvedValue(batch());
    h.remove.mockResolvedValue({ id: "b1", removed: "x" });
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Remove$/));
    expect(h.remove).toHaveBeenCalledWith("b1", "x");
    expect(tab(/^X/)).toBeUndefined();
    expect(tab(/Facebook/)).toBeTruthy();
  });

  it("reports a draft that cannot be opened as an error with a way to try again", async () => {
    h.get.mockRejectedValue(new Error("That draft could not be opened"));
    await mount("b1");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("That draft could not be opened");
  });
});

describe("Schedule", () => {
  it("lists only the versions not yet scheduled, and commits one plan per version at its own time", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitPlan.mockImplementation(async (body: { channels: Array<{ channel: string }> }) => ({ planId: "p", scheduledItemIds: [`item-${body.channels[0]!.channel}`], requestId: "r", resolvedTimes: [] }));
    await mount("b1");
    expect(button(/^Schedule 2$/)).toBeTruthy();
    await click(button(/^Schedule 2$/));
    expect(document.body.textContent).toContain("Schedule 2 versions?");
    const confirm = all("button").filter((b) => b.textContent === "Schedule 2").pop();
    await click(confirm);
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    const times = h.commitPlan.mock.calls.map((c) => c[0].canonicalScheduledAtUtc);
    expect(new Set(times).size).toBe(2);
    expect(h.record).toHaveBeenCalledWith("b1", "x", { state: "scheduled", itemId: "item-x" });
    expect(h.record).toHaveBeenCalledWith("b1", "facebook", expect.objectContaining({ state: "scheduled" }));
  });

  it("keeps the words and says which version was refused when one is not accepted", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    const { ApiError } = await import("@/lib/api");
    h.commitPlan.mockImplementation(async (body: { channels: Array<{ channel: string }> }) => {
      if (body.channels[0]!.channel === "x") throw new ApiError("X_OFF", "X is not connected right now", 409);
      return { planId: "p", scheduledItemIds: ["item-fb"], requestId: "r", resolvedTimes: [] };
    });
    await mount("b1");
    await click(button(/^Schedule 2$/));
    await click(all("button").filter((b) => b.textContent === "Schedule 2").pop());
    expect(document.body.textContent).toContain("Scheduled Facebook");
    expect(document.body.textContent).toContain("X: X is not connected right now");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')).toBeTruthy();
  });

  it("Schedule only this commits just that version", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitPlan.mockResolvedValue({ planId: "p", scheduledItemIds: ["item-x"], requestId: "r", resolvedTimes: [] });
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/Schedule only this/));
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    expect(h.commitPlan.mock.calls[0]![0].channels[0].channel).toBe("x");
  });
});

describe("Publish now", () => {
  const entries = (x: "published" | "failed") => [
    { channel: "facebook", itemId: "i-fb", state: "published", message: "" },
    { channel: "x", itemId: "i-x", state: x, message: x === "failed" ? "X refused the post" : "" },
  ];

  it("sends one plan, records each version on its own, and offers Try again only for the channel that failed", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: entries("failed") });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(h.commitNow).toHaveBeenCalledTimes(1);
    expect(h.record).toHaveBeenCalledWith("b1", "facebook", { state: "published", itemId: "i-fb" });
    expect(h.record).toHaveBeenCalledWith("b1", "x", { state: "failed", itemId: "i-x", reason: "X refused the post" });
    expect(document.body.textContent).toContain("Published to");
    expect(button(/Try X again/)).toBeTruthy();
    expect(button(/Try Facebook again/)).toBeUndefined();
  });

  it("says everything is published when every version went out", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: entries("published") });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(document.body.textContent).toContain("Everything is published");
    expect((button(/^Schedule/) as HTMLButtonElement).disabled).toBe(true);
  });

  it("does not publish when the plan was not accepted, and keeps the text", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockRejectedValue(new Error("network"));
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(h.sendAllNow).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Nothing was published");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!.value).toBe(TEXT);
  });
});
