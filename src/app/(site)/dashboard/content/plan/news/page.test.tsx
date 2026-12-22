// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ data: null as unknown, readError: false, posts: [] as Array<{ path: string; body: unknown }>, puts: [] as unknown[], postError: null as null | { code: string; message: string }, toasts: [] as string[], note: null as string | null, manageNote: null as string | null, price: 38 as number | null | "loading", autoApprove: true, autoChannels: null as unknown[] | null }));
vi.mock("sonner", () => ({ toast: { error: (m: string) => h.toasts.push(`error: ${m}`), success: (m: string) => h.toasts.push(`ok: ${m}`) } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/content/plan/news", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: (needs: string) => (needs === "edit" ? h.note : h.manageNote), useRoleAbilities: () => ({}) }));
vi.mock("@/components/role-fence", () => ({ RoleFence: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: ({ prefix = "" }: { prefix?: string }) => <>{prefix}40 Peaks</>, useActionCost: () => (h.price === null ? { state: "unknown" } : h.price === "loading" ? { state: "loading" } : { state: "priced", peaks: h.price, upTo: false }) }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/components/scheduler/use-scheduler-entitlements", () => ({ useSchedulerEntitlements: () => ({ data: {} }), schedulerFeatureEnabled: () => h.autoApprove }));
vi.mock("@/hooks/use-home-summary", () => ({ homeSummaryKey: ["home-summary"] }));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    api: {
      get: async (path: string) => {
        if (path === "/v1/content/plan/news") { if (h.readError) throw new Error("boom"); return h.data; }
        if (path === "/v1/content/auto-write") return { channels: h.autoChannels ?? [{ channel: "linkedin", name: "LinkedIn", connected: true, mode: "ask", canSelf: false }, { channel: "x", name: "X", connected: false, mode: "ask", canSelf: false }, { channel: "facebook", name: "Facebook", connected: false, needsReconnect: true, mode: "ask", canSelf: false }] };
        throw new Error(`no route ${path}`);
      },
      put: async (_p: string, body: unknown) => { h.puts.push(body); return body; },
      post: async (path: string, body: unknown) => {
        h.posts.push({ path, body });
        if (h.postError) throw Object.assign(new Error(h.postError.message), h.postError);
        return path.endsWith("/approve") ? { scheduled: [{ channel: "linkedin", at: "x", itemId: "i" }], undoUntil: new Date(Date.now() + 15_000).toISOString() } : { restoreUntil: "x" };
      },
    },
  };
});

const Page = (await import("./page")).default;

const FUTURE = new Date(Date.now() + 26 * 3_600_000).toISOString();
const channel = (name: string, key: string, chosen = true) => ({ channel: key, name, chosen, fit: null, fitWhy: null, contentType: null, at: null, suggestedAt: FUTURE, bestTime: null, text: "t", hook: null, hashtags: [], firstComment: null, link: null, media: [], checks: [] });
const story = (over: Record<string, unknown> = {}) => ({
  row: { kind: "news", id: "n1", origin: "peakhour", title: "Kerala pepper harvest starts two weeks early", why: "", madeBy: { label: "Peakhour wrote it" }, writtenAt: new Date(Date.now() - 86_400_000).toISOString(), peaksSpent: null, usefulUntil: new Date(Date.now() + 5 * 86_400_000).toISOString(), usefulWhy: null, goesOutAt: null, timePassed: false, snoozedUntil: null, expected: null, channels: [channel("LinkedIn", "linkedin"), channel("X", "x", false)], canDecide: true, cannotDecideWhy: null, actions: ["approve", "remove"] },
  text: "The harvest has started two weeks early.\n\nFor anyone who buys pepper, that means two things.",
  expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  proof: {
    saved: true,
    sources: [
      { role: "main", name: "Spice Trade Weekly", headline: "Early start to pepper picking", publishedAt: "2026-11-28T06:00:00.000Z", url: "https://stw.example/a", reliability: "very" },
      { role: "same", name: "Kerala Farm News", headline: null, publishedAt: null, url: null, reliability: "reliable" },
    ],
    checks: [{ key: "agree", ok: true, title: "The sources agree", detail: "84 out of 100 sure." }, { key: "fresh", ok: true, title: "Written fresh, not copied", detail: "compared with all 2 articles" }, { key: "voice", ok: true, title: "Sounds like you", detail: "matches your brand voice" }],
    allPassed: true,
  },
  ...over,
});
const feed = (over: Record<string, unknown> = {}) => ({ zone: "Asia/Kolkata", writeNewsForMe: true, skipLastLook: false, skipAllowed: true, selfChannels: ["x"], mayPostBySelf: false, sourceCount: 3, ready: [story()], notWritten: [], waiting: { count: 0, shown: [], windowHours: 6 }, ...over });

let root: Root;
let qcRef: QueryClient;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  Object.assign(h, { data: feed(), readError: false, posts: [], puts: [], postError: null, toasts: [], note: null, manageNote: null, price: 38, autoApprove: true, autoChannels: null });
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qcRef = qc;
  await act(async () => { root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) ?? null;
const inDialog = (text: string) => [...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent?.includes(text)) ?? null;
const press = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await tick(); };

describe("Plan > News", () => {
  it("shows the post, where it comes from in the owner's words, and the checks", async () => {
    await mount();
    const t = container.textContent ?? "";
    expect(t).toContain("Kerala pepper harvest starts two weeks early");
    expect(t).toContain("Waiting for your OK · expires");
    expect(t).toContain("2 sources agree");
    for (const w of ["Main source", "Says the same", "Spice Trade Weekly", "Very reliable", "Reliable", "Early start to pepper picking"]) expect(t, w).toContain(w);
    expect(t).toContain("Checks before it reached you: all passed");
    expect(t).not.toMatch(/Confidence|trust \d/);
    expect(container.querySelector("a[href='https://stw.example/a']")?.getAttribute("rel")).toContain("noopener");
  });

  it("the scheduling box does not exist until Approve and schedule is pressed, then opens and approves through Needs your OK", async () => {
    await mount();
    expect(container.textContent).not.toContain("When should this go out?");
    await press(button("Approve and schedule"));
    expect(container.textContent).toContain("When should this go out?");
    expect(container.textContent).toContain("Your best time");
    await press(button("· free"));
    expect(h.posts).toHaveLength(1);
    expect(h.posts[0]!.path).toBe("/v1/content/needs-ok/news/n1/approve");
    expect(h.posts[0]!.body).toEqual({ channels: [{ channel: "linkedin", at: FUTURE }] });
    expect(h.toasts.some((m) => m.startsWith("ok: 1 post scheduled"))).toBe(true);
  });

  it("sends the reminder only when it was turned on; the box has no switch for posting without asking", async () => {
    await mount();
    await press(button("Approve and schedule"));
    expect(container.querySelector("#news-skip")).toBeNull();
    expect(container.textContent).not.toContain("last look");
    await press(container.querySelector("#news-remind"));
    await press(button("· free"));
    expect(h.posts[0]!.body).toMatchObject({ remindMe: true });
    expect(h.posts[0]!.body).not.toHaveProperty("autoApprove");
    expect(h.posts[0]!.body).not.toHaveProperty("skipLastLookNext");
  });

  it("in pick mode a missing time is said as that, not as 'no suggested time'", async () => {
    await mount();
    await press(button("Approve and schedule"));
    await press(container.querySelector("button[role=radio][value=pick]"));
    const input = container.querySelector("input[type=datetime-local]") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("Pick a date and time.");
    expect(container.textContent).not.toContain("no suggested time");
  });

  it("a refused schedule says so and the draft stays; someone else having decided it points to Calendar", async () => {
    h.postError = { code: "INTERNAL", message: "HTTP 500" };
    await mount();
    await press(button("Approve and schedule"));
    await press(button("· free"));
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Couldn't schedule this post. It is still waiting here for your OK.");
    h.postError = { code: "ALREADY_DECIDED", message: "x" };
    await press(button("· free"));
    expect(container.textContent).toContain("Someone else has already dealt with this draft.");
    expect(container.querySelector("a[href='/dashboard/calendar']")).not.toBeNull();
  });

  it("someone else having decided it refreshes the same lists an approval does (Calendar and Home too)", async () => {
    h.postError = { code: "ALREADY_DECIDED", message: "x" };
    await mount();
    const spy = vi.spyOn(qcRef, "invalidateQueries");
    await press(button("Approve and schedule"));
    await press(button("· free"));
    const keys = spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey));
    for (const k of ['["scheduler:items"]', '["linkedin-scheduled-items"]', '["needs-you"]', '["pipeline-ideas"]']) expect(keys, k).toContain(k);
  });

  it("a person who changed the draft, and a viewer, are told in the design's words, and cannot approve", async () => {
    h.data = feed({ ready: [story({ row: { ...story().row, canDecide: false, cannotDecideWhy: "You sent this one. An owner or admin approves it.", actions: [] } })] });
    await mount();
    expect(container.textContent).toContain("You sent this one. An owner or admin approves it."); // the api's own words
    h.data = feed({ ready: [story({ row: { ...story().row, canDecide: false, cannotDecideWhy: null, actions: [] } })] });
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(container.textContent).toContain("You changed this draft, so someone else has to approve it.");
    expect((button("Approve and schedule") as HTMLButtonElement).disabled).toBe(true);
    act(() => root.unmount());
    root = createRoot(container);
    h.note = "Viewers can't approve.";
    await mount();
    expect(container.textContent).toContain("You can read drafts, not approve them.");
  });

  it("a draft with no saved sources says to check the facts, and a channel that is not connected says Connect", async () => {
    h.data = feed({ ready: [story({ proof: { saved: false, sources: [], checks: [], allPassed: true }, row: { ...story().row, channels: [channel("X", "x")] } })] });
    await mount();
    expect(container.textContent).toContain("No sources were saved for this draft.");
    expect(container.textContent).toContain("X is not connected.");
    expect(container.querySelector("a[href='/dashboard/integrations']")?.textContent).toBe("Connect");
  });

  it("a stopped login and a never-connected channel are two groups, each with its own sentence and button", async () => {
    h.data = feed({ ready: [story({ row: { ...story().row, channels: [channel("X", "x"), channel("Facebook", "facebook")] } })] });
    await mount();
    const text = container.textContent ?? "";
    expect(text).toContain("X is not connected.");
    expect(text).toContain("Facebook: needs reconnecting.");
    expect(text).not.toContain("Facebook is not connected");
    const labels = [...container.querySelectorAll("a[href='/dashboard/integrations']")].map((a) => a.textContent);
    expect(labels.sort()).toEqual(["Connect", "Reconnect"]);
  });

  it("a channel whose connection could not be read is neither 'stopped' nor 'not connected'", async () => {
    h.autoChannels = [{ channel: "x", name: "X", connected: false, connectionUnknown: true, needsReconnect: true, mode: "ask", canSelf: false }];
    h.data = feed({ ready: [story({ row: { ...story().row, channels: [channel("X", "x")] } })] });
    await mount();
    expect(container.textContent).not.toContain("X: needs reconnecting");
    expect(container.textContent).not.toContain("X is not connected");
  });

  it("shows loading, error with Try again, and the two empty states as different things", async () => {
    h.readError = true;
    await mount();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Your drafts are safe.");
    expect(button("Try again")).not.toBeNull();
    expect(container.querySelector("article")).toBeNull();
    expect(container.textContent).not.toContain("No news to approve");
    act(() => root.unmount());
    root = createRoot(container);
    h.readError = false;
    h.data = feed({ ready: [], sourceCount: 0 });
    await mount();
    expect(container.textContent).toContain("Add a news source to start");
    act(() => root.unmount());
    root = createRoot(container);
    h.data = feed({ ready: [], sourceCount: 3 });
    await mount();
    expect(container.textContent).toContain("No news to approve");
    expect(container.textContent).toContain("Peakhour is reading your 3 news sources.");
  });

  it("a failed refresh with drafts on screen is a notice above them, never a blank page", async () => {
    await mount();
    expect(container.querySelector("article")).not.toBeNull();
    h.readError = true;
    await act(async () => { await qcRef.invalidateQueries(); });
    await tick();
    expect(container.querySelector("article")).not.toBeNull();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Couldn't load the latest news.");
    expect(container.textContent).not.toContain("Your drafts are safe.");
  });

  it("when writing is off the empty state does not claim Peakhour is reading", async () => {
    h.data = feed({ ready: [], writeNewsForMe: false });
    await mount();
    expect(container.textContent).toContain("News writing is off");
    expect(container.textContent).not.toContain("is reading your");
  });

  it("lists the stories waiting for a second source and the ideas not written yet; Write news for me changes the setting", async () => {
    h.data = feed({ waiting: { count: 3, shown: [{ title: "Clove imports may be delayed", sourceName: "Kerala Farm News" }, { title: "New label rule", sourceName: null }], windowHours: 6 }, notWritten: [{ id: "i9", title: "Why real cardamom costs more", sourceCount: 2 }] });
    await mount();
    const t = container.textContent ?? "";
    expect(t).toContain("Waiting for a second source");
    expect(t).toContain("Clove imports may be delayed · Kerala Farm News");
    expect(t).toContain("and 1 more");
    expect(t).toContain("Checked, not written yet");
    expect(container.querySelector("a[href='/dashboard/strategist/i9']")?.textContent).toContain("Draft it · 40 Peaks");
    await press(container.querySelector("#write-news"));
    expect(h.puts).toEqual([{ writeNewsForMe: false }]); // off: no question, no confirm
  });

  it("turning Write news for me ON asks first with the price per article, to the next 5, and sends confirm only after Turn it on", async () => {
    h.data = feed({ ready: [], writeNewsForMe: false });
    await mount();
    await press(container.querySelector("#write-news"));
    expect(h.puts).toEqual([]);
    const dialog = document.querySelector("[role=alertdialog]")!;
    expect(dialog.textContent).toContain("Each article it writes uses 40 Peaks.");
    await press(inDialog("Not now"));
    expect(h.puts).toEqual([]);
    await press(container.querySelector("#write-news"));
    await press(inDialog("Turn it on"));
    expect(h.puts).toEqual([{ writeNewsForMe: true, confirm: true }]);
  });

  it("with no price on the rate card the question says where the price is, not a number", async () => {
    h.price = null;
    h.data = feed({ ready: [], writeNewsForMe: false });
    await mount();
    await press(container.querySelector("#write-news"));
    expect(document.querySelector("[role=alertdialog]")!.textContent).toContain("The price is on your Peaks page.");
  });

  it("Post news without asking me: the page says what it means, which channels it posts on, and turns it off without a question", async () => {
    h.data = feed({ skipLastLook: true });
    await mount();
    const t = container.textContent ?? "";
    expect(t).toContain("Post news without asking me");
    expect(t).toContain("posted for you without your OK, on the channels you set to Post by itself in Autonomy");
    expect(t).toContain("The Emergency stop in Autonomy stops it.");
    await press(container.querySelector("#post-without-asking"));
    expect(h.puts).toEqual([{ skipLastLook: false }]);
  });

  it("on with no news channel set to Post by itself says nothing will post yet", async () => {
    h.data = feed({ skipLastLook: true, selfChannels: [] });
    await mount();
    expect(container.textContent).toContain("no news channel is set to Post by itself in Autonomy, so every post still waits for your OK");
  });

  it("not in the plan: the switch is disabled with the plan wording; an owner whose plan lost it can still turn it off", async () => {
    h.data = feed({ skipAllowed: false });
    await mount();
    expect((container.querySelector("#post-without-asking") as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain("Not in your plan: every post waits for your OK.");
    act(() => root.unmount());
    root = createRoot(container);
    h.data = feed({ skipAllowed: false, skipLastLook: true });
    await mount();
    expect((container.querySelector("#post-without-asking") as HTMLButtonElement).disabled).toBe(false);
  });

  it("an editor sees the saved choice but cannot change it", async () => {
    h.manageNote = "Only an owner or admin can change this.";
    h.data = feed({ skipLastLook: true });
    await mount();
    expect((container.querySelector("#post-without-asking") as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain("Only an owner or admin can change this.");
  });

  it("while the price is loading the question says so and Turn it on stays disabled until it resolves", async () => {
    h.price = "loading";
    h.data = feed({ ready: [], writeNewsForMe: false });
    await mount();
    await press(container.querySelector("#write-news"));
    expect(document.querySelector("[role=alertdialog]")!.textContent).toContain("Checking the price…");
    expect((inDialog("Turn it on") as HTMLButtonElement).disabled).toBe(true);
  });
});
