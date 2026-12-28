// @vitest-environment jsdom
/**
 * Content > Create, the whole page with the api, the scheduler and the heavy children replaced (nothing here reaches the network).
 * Repurpose shows every price from the quote and writes only what was ticked; a changed original marks a version and changes nothing; Schedule commits one plan per version
 * at its own time and records each; Publish now sends one plan and reports each channel on its own; a failed channel is the only one offered "Try again".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { originalHash } from "@/lib/content-create-versions";
import { settlePolling } from "@/lib/scheduler/publish-now";
import { ApiError } from "@/lib/api";
import { holdTeamZoneFor, setTeamTimeZone as setTeamTimeZoneForTest, teamTimeZone } from "@/lib/team-time-zone";
import { useCreateSession, type Session } from "./use-create-session";

const T0 = "2026-12-17T10:00:00.000Z";
const T1 = "2026-12-17T10:00:05.000Z";
const TEXT = "Fresh bread is out of the oven this morning.";
const h = vi.hoisted(() => ({
  get: vi.fn(), create: vi.fn(), refresh: vi.fn(), latest: vi.fn(), save: vi.fn(), remove: vi.fn(), record: vi.fn(),
  repurpose: vi.fn(), quote: vi.fn(), recommend: vi.fn(),
  listItems: vi.fn(), listPlans: vi.fn(), commitPlan: vi.fn(), commitNow: vi.fn(), sendAllNow: vi.fn(), sendNow: vi.fn(),
  toastError: vi.fn(), toastSuccess: vi.fn(), toastInfo: vi.fn(),
  approve: vi.fn(), xQuote: vi.fn(), identity: vi.fn(), integrations: vi.fn(), metaPublish: vi.fn(),
  checkPost: vi.fn(), rewrite: vi.fn(), list: vi.fn(), discard: vi.fn(),
  wpOptions: vi.fn(), getItem: vi.fn(), mainImagePicker: vi.fn(),
}));

vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ org: { _id: "org-1" }, business: { _id: "biz-1", name: "Table Story" }, isAuthenticated: true }),
  useOptionalAuth: () => ({ org: { _id: "org-1" }, business: { _id: "biz-1", name: "Table Story" }, isAuthenticated: true }),
}));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, info: h.toastInfo, error: h.toastError, warning: vi.fn() } }));
// the api keeps what was recorded: a read after a record shows it (the page reads the draft again after recording)
const srv = vi.hoisted(() => ({ states: {} as Record<string, { state: string; itemId: string; reason?: string }>, viewer: false }));
// the team clock: India time and known, unless a test says the settings have not answered yet
const clock = vi.hoisted(() => {
  type State = "loading" | "ready" | "failed" | "no-business";
  let v = { zone: "Asia/Kolkata", ready: true, unset: false, state: "ready" as State, businessKey: "biz1" as string | null, retry: () => {} };
  const subs = new Set<() => void>();
  const retry = vi.fn();
  return {
    retry,
    applied: "" as string,
    get: () => v,
    // `ready` alone says loading/ready; `state` says failed or no-business
    set: (n: Partial<{ zone: string; ready: boolean; unset: boolean; state: State; businessKey: string | null }>) => {
      const ready = n.ready ?? (n.state ? n.state === "ready" : v.ready);
      v = { ...v, ...n, ready, state: n.state ?? (ready ? "ready" : "loading"), retry };
      subs.forEach((f) => f());
    },
    sub: (f: () => void) => (subs.add(f), () => void subs.delete(f)),
  };
});
vi.mock("@/hooks/use-inbox-desk", async () => {
  const React = await import("react");
  return {
    useTeamClock: () => {
      const v = React.useSyncExternalStore(clock.sub, clock.get);
      // the real hook sets the shared holder when its answer CHANGES; a sibling can reset it afterwards, so it is not forced back on every render here
      if (clock.applied !== v.zone) {
        clock.applied = v.zone;
        setTeamTimeZoneForTest(v.zone);
      }
      return v;
    },
  };
});
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: (_n: string, what: string) => (srv.viewer ? `Viewers can't ${what}.` : null) }));
vi.mock("@/lib/api/content-create", () => ({
  contentCreate: {
    create: h.create,
    get: async (id: string) => {
      const dto = await h.get(id);
      if (!dto?.create) return dto;
      return { ...dto, create: { ...dto.create, versions: dto.create.versions.map((v: { platform: string }) => (srv.states[v.platform] ? { ...v, state: srv.states[v.platform]!.state, scheduledItemId: srv.states[v.platform]!.itemId, failReason: srv.states[v.platform]!.reason ?? null } : v)) } };
    },
    latest: h.latest,
    list: h.list,
    discard: h.discard,
    save: h.save,
    remove: h.remove,
    record: async (id: string, platform: string, rec: { state: string; itemId: string; reason?: string }) => {
      srv.states[platform] = rec;
      return h.record(id, platform, rec);
    },
    sendForApproval: h.approve,
    wordpressOptions: h.wpOptions,
  },
}));
vi.mock("@/lib/api/repurpose", () => ({ repurpose: h.repurpose, repurposeQuote: h.quote, recommendPlatforms: h.recommend }));
vi.mock("@/lib/api/x", () => ({ xApi: { quote: h.xQuote } }));
vi.mock("@/lib/api/content", () => ({ createDraft: vi.fn(), checkPost: h.checkPost, rewriteContent: h.rewrite }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => ({ state: "priced", peaks: 25, upTo: false }) }));
vi.mock("@/lib/scheduler/client", () => ({ scheduler: { commitPlan: h.commitPlan, getItem: h.getItem, listPlans: h.listPlans, listItems: h.listItems } }));
vi.mock("@/lib/scheduler/publish-now", async (orig) => ({ ...(await orig<typeof import("@/lib/scheduler/publish-now")>()), commitNow: h.commitNow, sendAllNow: h.sendAllNow, sendNow: h.sendNow, refreshQueued: h.refresh }));
// the channels'' best times: a test sets `bestMock.v` (and re-renders by touching the clock) to say what the api answered
const bestMock = vi.hoisted(() => ({ v: { views: {} as Record<string, unknown>, settled: true } }));
vi.mock("@/components/scheduler/use-best-times", () => ({ useBestTimes: () => ({}), useBestTimesState: () => bestMock.v }));
vi.mock("@/components/composer", () => ({ DrivePicker: (p: { addLabel?: string; destination: unknown; single?: boolean }) => { if (p.addLabel === "Change the image") h.mainImagePicker(p); return null; } }));
vi.mock("@/app/(site)/dashboard/content/linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => h.identity() }));
vi.mock("@/lib/nav-queries", () => ({
  contentHubIntegrationsQuery: () => ({
    queryKey: ["content-hub-integrations"],
    queryFn: async () => {
      const given = h.integrations() as unknown;
      // `{ only: [...] }` replaces the whole list; an array is added to the usual two connected channels
      const list = given && !Array.isArray(given) ? (given as { only: unknown[] }).only : [
        { provider: "x", connected: true },
        { provider: "facebook_pages", connected: true, account: { extra: { pages: [{ pageId: "p1", pageName: "Acme Page" }] } } },
        ...((given as unknown[] | undefined) ?? []),
      ];
      const meta = h.metaPublish();
      return { integrations: list, ...(meta ? { metaPublish: meta } : {}) };
    },
  }),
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
/** One-version actions go through the confirm box (its price line, X off until its price is read): open it, then confirm. */
async function viaConfirm(trigger: RegExp, confirm: string) {
  await click(button(trigger));
  await click(all("button").filter((b) => b.textContent === confirm).pop());
}
/** A WordPress article's "When": choose a date and time (the page holds one already). */
async function chooseDate() {
  const when = [...document.querySelectorAll("select")].find((x) => x.textContent?.includes("Choose a date and time"))!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(when, "at");
    when.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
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
/** A date ahead of whenever this runs: a fixed one turns the spec red on that day. */
const NEXT_WEEK = new Date(Date.now() + 8 * 86_400_000).toISOString().slice(0, 10);
const quoteFor = (channels: string[]) => ({
  channels: channels.map((channel) => ({ channel, kind: "post", pieces: 2, peaks: 280 })),
  posts: { units: channels.length, quote: { token: "tok-posts", expiresAt: FUTURE } },
  articles: null,
  totalPeaks: 280 * channels.length,
  free: false,
});
const version = (platform: string, over: Record<string, unknown> = {}) => ({
  platform, original: false, text: `${platform} words`, thread: null, whatChanged: "Shorter, with a question.", hashtags: [], firstComment: null, mediaUrls: [], state: "draft",
  writtenFromHash: originalHash(TEXT), edited: false, scheduledItemId: null, scheduledAt: null, failReason: null, blog: null, ...over,
});
const batch = (versions: Array<Record<string, unknown>> = [version("x")]) => ({
  id: "b1", title: "t", status: "draft",
  create: { updatedAt: T0, originalText: TEXT, originalHash: originalHash(TEXT), versions: [version("facebook", { original: true, text: TEXT, whatChanged: null, writtenFromHash: null }), ...versions] },
});

let qcCurrent: QueryClient;
/** Extra props for the workspace in one test (the Drafts list open, the seed text). */
let extra: { draftsOpen?: boolean; onDrafts?: (open: boolean) => void; seedText?: string; ideaId?: string } = {};
function render(batchParam: string | null, channel: string | null = null, seedPhoto: string | null = null) {
  root.render(
    <QueryClientProvider client={qcCurrent}>
      <CreateWorkspace seedText={extra.seedText ?? (batchParam ? "" : TEXT)} seedPhoto={seedPhoto} batchParam={batchParam} onBatch={onBatch} channel={channel} {...(extra.ideaId ? { ideaId: extra.ideaId } : {})} {...(extra.draftsOpen !== undefined ? { draftsOpen: extra.draftsOpen } : {})} {...(extra.onDrafts ? { onDrafts: extra.onDrafts } : {})} />
    </QueryClientProvider>,
  );
}
async function mount(batchParam: string | null = null, channel: string | null = null, seedPhoto: string | null = null) {
  qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => render(batchParam, channel, seedPhoto));
  await settle();
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  for (const m of Object.values(h)) m.mockReset();
  for (const k of Object.keys(srv.states)) delete srv.states[k];
  srv.viewer = false;
  clock.applied = "";
  bestMock.v = { views: {}, settled: true };
  clock.set({ zone: "Asia/Kolkata", ready: true, unset: false, businessKey: "biz1" });
  clock.retry.mockReset();
  settlePolling.delayMs = 0;
  h.xQuote.mockResolvedValue({ total: 12 });
  h.wpOptions.mockRejectedValue(new Error("unreachable"));
  h.listPlans.mockResolvedValue({ plans: [], nextCursor: null });
  h.listItems.mockResolvedValue({ items: [] });
  h.identity.mockReturnValue({ data: undefined, isError: false, refetch: vi.fn() });
  h.integrations.mockReturnValue([]);
  h.metaPublish.mockReset().mockReturnValue(undefined);
  h.checkPost.mockResolvedValue({ platform: "facebook", score: 60, band: "fair", parts: [{ key: "hook", label: "Hook", score: 60, band: "fair", reasons: [{ ok: false, text: "Put a number first." }] }], suggestions: ["Put a number first."], chars: 40, maxChars: 3000 });
  window.sessionStorage.clear();
  h.recommend.mockResolvedValue({ recommendations: [] });
  h.quote.mockImplementation(async (channels: string[]) => quoteFor(channels));
  extra = {};
  h.latest.mockResolvedValue({ draft: null });
  h.list.mockResolvedValue({ drafts: [], next: null, counts: { all: 0, mine: 0 } });
  h.save.mockResolvedValue({ id: "b1", edited: [], updatedAt: T1 });
  h.create.mockResolvedValue({ id: "b1", updatedAt: T0 });
  onBatch.mockReset();
  h.record.mockResolvedValue({ updatedAt: T1 });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("Drive's Use in a post", () => {
  it("the post starts with that file attached, and the last draft does not replace it", async () => {
    await mount(null, null, "https://m.test/hamper.png");
    const img = document.querySelector('img[alt$="photo 1"]') as HTMLImageElement | null;
    expect(img?.getAttribute("src") ?? "").toContain("hamper.png");
    expect(h.latest).not.toHaveBeenCalled();
  });
  it("without a file the post starts with no photo", async () => {
    await mount();
    expect(document.querySelector('img[alt$="photo 1"]')).toBeNull();
  });
});

describe("A draft written for a Plan idea (?idea=)", () => {
  const IDEA = "a1b2c3d4e5f60718293a4b5c";
  it("the saved draft is tied to the idea: the idea's id goes with the create", async () => {
    extra = { ideaId: IDEA };
    h.get.mockResolvedValue(batch());
    await mount();
    await click(button(/^Save draft$/));
    expect(h.create).toHaveBeenCalledWith({ originalChannel: "facebook", originalText: TEXT, originalHash: originalHash(TEXT), ideaId: IDEA });
  });
  it("★when the api says the idea already had a draft (a second tab), the typed words are NEVER thrown away: they are saved as their own draft (no idea), the press carries on with it, and the merchant is told", async () => {
    extra = { ideaId: IDEA };
    h.create.mockResolvedValueOnce({ id: "older", updatedAt: T0, existing: true }).mockResolvedValueOnce({ id: "mine", updatedAt: T0 });
    h.get.mockResolvedValue(batch());
    await mount();
    await click(button(/^Save draft$/));
    expect(h.create).toHaveBeenNthCalledWith(2, { originalChannel: "facebook", originalText: TEXT, originalHash: originalHash(TEXT), ideaId: IDEA, separate: true });
    expect(onBatch).toHaveBeenCalledWith("mine");
    expect(onBatch).not.toHaveBeenCalledWith("older");
    expect(h.save).toHaveBeenCalled();
    expect(h.toastInfo).toHaveBeenCalledWith("This idea already had a draft, so your words were saved as a separate draft.");
  });
  it("★when the idea's draft is someone else's (409), the api's sentence is the whole answer: shown as it is, nothing opened, the text left alone", async () => {
    extra = { ideaId: IDEA };
    h.create.mockRejectedValue(new ApiError("CONFLICT", "Priya Shah is writing this idea.", 409));
    await mount();
    await click(button(/^Save draft$/));
    expect(h.toastError).toHaveBeenCalledWith("Priya Shah is writing this idea.");
    expect(onBatch).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("a post with no idea sends no idea", async () => {
    await mount();
    await click(button(/^Save draft$/));
    expect(h.create.mock.calls[0]![0]).not.toHaveProperty("ideaId");
  });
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
    expect(h.create).toHaveBeenCalledWith({ originalChannel: "facebook", originalText: TEXT, originalHash: originalHash(TEXT) });
    expect(h.repurpose).toHaveBeenCalledTimes(1);
    const [req, tokens] = h.repurpose.mock.calls[0]!;
    expect(req.platforms).toEqual(["x"]);
    expect(req.create).toEqual({ batchId: "b1", originalText: TEXT, originalHash: originalHash(TEXT) });
    expect(tokens).toEqual({ posts: "tok-posts" });
    expect(onBatch).toHaveBeenCalledWith("b1");
    expect(tab(/^X/)).toBeTruthy();
    // the first newly written tab opens
    expect(tab(/^X/)!.getAttribute("aria-selected")).toBe("true");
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
    h.get.mockResolvedValueOnce(batch()).mockResolvedValue({ ...batch(), create: { ...batch().create, versions: (batch().create.versions as Array<{ platform: string }>).filter((v) => v.platform !== "x") } });
    h.remove.mockResolvedValue({ id: "b1", removed: "x", updatedAt: T1 });
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Remove$/));
    expect(h.remove).toHaveBeenCalledWith("b1", "x");
    expect(tab(/^X/)).toBeUndefined();
    expect(tab(/Facebook/)).toBeTruthy();
  });

  it("the version tabs scroll sideways only: no up and down scrollbar on a one-row strip", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    const strip = document.querySelector('[role="tablist"][aria-label="Versions"]');
    expect(strip?.className).toContain("overflow-x-auto");
    expect(strip?.className).toContain("overflow-y-hidden");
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
    // ★the times offered are 9:00 and 9:30 on the TEAM clock (India time here), so the instants are 03:30 and 04:00 UTC whatever zone this machine is in
    expect(times.every((t) => /T0[34]:[03]0:00\.000Z$/.test(t))).toBe(true);
    expect(h.commitPlan.mock.calls.every((c) => c[0].timezone === "Asia/Kolkata")).toBe(true);
    expect(h.record).toHaveBeenCalledWith("b1", "x", { state: "scheduled", itemId: "item-x" });
    expect(h.record).toHaveBeenCalledWith("b1", "facebook", expect.objectContaining({ state: "scheduled" }));
  });

  it("★waits for the team zone before reading the draft: settings that answer AFTER the read cannot leave the times hours off", async () => {
    clock.set({ zone: "Asia/Kolkata", ready: false });
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitPlan.mockImplementation(async (body: { channels: Array<{ channel: string }> }) => ({ planId: "p", scheduledItemIds: [`item-${body.channels[0]!.channel}`], requestId: "r", resolvedTimes: [] }));
    await mount("b1");
    expect(h.get).not.toHaveBeenCalled(); // nothing is read, and no wall time is made, in a guessed zone
    await act(async () => clock.set({ zone: "Europe/London", ready: true }));
    await settle();
    expect(h.get).toHaveBeenCalled();
    await click(button(/^Schedule 2$/));
    await click(all("button").filter((b) => b.textContent === "Schedule 2").pop());
    const times = h.commitPlan.mock.calls.map((c) => c[0].canonicalScheduledAtUtc);
    // 9:30 and 10:00 on London's clock in winter are 09:30Z and 10:00Z (India time would have given 04:00Z and 04:30Z)
    expect(times.every((t) => /T(09:30|10:00):00\.000Z$/.test(t))).toBe(true);
    expect(h.commitPlan.mock.calls.every((c) => c[0].timezone === "Europe/London")).toBe(true);
  });

  it("★a new post made once the zone arrives is offered 9:00 on the REAL clock: the first answer is adopted, never converted from India time", async () => {
    clock.set({ zone: "Asia/Kolkata", ready: false });
    await mount();
    await act(async () => clock.set({ zone: "Europe/London", ready: true }));
    await settle();
    const input = host.querySelector<HTMLInputElement>('input[type="datetime-local"]');
    expect(input?.value).toMatch(/T09:00$/);
  });

  it("★another business: times typed for the old one are reset to the new one's own first times, not moved off the old clock", async () => {
    clock.set({ zone: "Europe/London", ready: true });
    await mount();
    expect(host.querySelector<HTMLInputElement>('input[type="datetime-local"]')?.value).toMatch(/T09:00$/);
    await act(async () => clock.set({ ready: false, businessKey: "biz2" })); // the other business's settings are on the way
    await act(async () => clock.set({ zone: "America/New_York", ready: true }));
    await settle();
    expect(host.querySelector<HTMLInputElement>('input[type="datetime-local"]')?.value).toMatch(/T09:00$/);
  });

  it("★a sibling that renders with no business, between Create's render and Schedule, cannot change what Create commits: Create hands on the zone of its own clock", async () => {
    clock.set({ zone: "Europe/London", ready: true });
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitPlan.mockImplementation(async (body: { channels: Array<{ channel: string }> }) => ({ planId: "p", scheduledItemIds: [`item-${body.channels[0]!.channel}`], requestId: "r", resolvedTimes: [] }));
    await mount("b1");
    // what a sibling rendering `useTeamClock()` with no business does to the shared holder: it drops back to India time
    holdTeamZoneFor("none");
    setTeamTimeZoneForTest(null);
    expect(teamTimeZone()).toBe("UTC");
    await click(button(/^Schedule 2$/));
    await click(all("button").filter((b) => b.textContent === "Schedule 2").pop());
    const times = h.commitPlan.mock.calls.map((c) => c[0].canonicalScheduledAtUtc);
    expect(times.length).toBe(2);
    expect(times.every((t) => /T(09:30|10:00):00\.000Z$/.test(t))).toBe(true); // London winter, not the 04:00Z India time would give
    expect(h.commitPlan.mock.calls.every((c) => c[0].timezone === "Europe/London")).toBe(true);
  });

  it("★a business that is briefly missing and comes back is the SAME business: a scheduled version keeps its time and typed times survive; a different business LEAVES the draft (never read under the other business)", async () => {
    const box: { s: Session | null } = { s: null };
    function Probe() {
      const s = useCreateSession({ seedText: "", batchParam: "b1", onBatch, channel: null });
      useEffect(() => {
        box.s = s;
      });
      return null;
    }
    h.get.mockResolvedValue(batch([version("x", { state: "scheduled", scheduledItemId: "item-x", scheduledAt: "2026-12-25T04:00:00.000Z" }), version("instagram")]));
    qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await act(async () => root.render(<QueryClientProvider client={qcCurrent}><Probe /></QueryClientProvider>));
    await settle();
    const timeOf = (p: string) => box.s!.all.find((v) => v.platform === p)?.time;
    expect(timeOf("x")).toBe("2026-12-25T09:30"); // 04:00Z on India's clock
    await act(async () => box.s!.setTime("instagram", "2026-12-30T08:15"));
    await act(async () => clock.set({ state: "no-business", businessKey: null }));
    await act(async () => clock.set({ state: "ready", ready: true, businessKey: "biz1" }));
    await settle();
    expect(timeOf("x")).toBe("2026-12-25T09:30");
    expect(timeOf("instagram")).toBe("2026-12-30T08:15");
    // a DIFFERENT business: the draft is the other business's, so it is left on purpose and never read again under this one
    h.get.mockClear();
    await act(async () => clock.set({ ready: false, businessKey: "biz2" }));
    await act(async () => clock.set({ zone: "Asia/Kolkata", ready: true }));
    await settle();
    expect(box.s!.all).toHaveLength(0);
    expect(onBatch).toHaveBeenLastCalledWith(null);
    expect(h.get).not.toHaveBeenCalled();
  });

  it("★a team zone that cannot be read is an error with Retry, and nothing can be scheduled or published on a guess", async () => {
    clock.set({ state: "failed" });
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("time zone");
    expect(button(/^Schedule/)).toBeUndefined();
    expect(button(/^Publish now$/)).toBeUndefined();
    expect(h.get).not.toHaveBeenCalled();
    await click(button(/^Try again$|^Retry$/));
    expect(clock.retry).toHaveBeenCalled();
  });

  it("with no business to ask about, Create says so instead of spinning for ever", async () => {
    clock.set({ state: "no-business" });
    await mount();
    expect(host.textContent).toContain("Choose a business");
    expect(host.querySelector('[role="status"][aria-busy="true"]')).toBeNull();
  });

  it("names the clock beside the time input, so nobody has to convert", async () => {
    clock.set({ zone: "America/New_York", ready: true });
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(document.body.textContent).toContain("Goes out · New York time");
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
    await viaConfirm(/Schedule only this/, "Schedule");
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

  it("★asks for the plan in the team's zone (the page's own clock), not this browser's", async () => {
    clock.set({ zone: "Europe/London", ready: true });
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: entries("published") });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(h.commitNow).toHaveBeenCalledWith(expect.objectContaining({ timezone: "Europe/London" }));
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

describe("round 1 review: the first Repurpose, typing while it writes", () => {
  it("★does not flash the loading page or read the draft twice when the address catches up with the draft the page just made", async () => {
    h.repurpose.mockResolvedValue({ socialPostId: "b1", adaptations: [{ platform: "x" }], blogDrafts: [], failedPlatforms: [] });
    h.get.mockResolvedValue(batch());
    await mount();
    await click(button(/^Repurpose$/));
    await click(all('[role="checkbox"]').find((c) => c.id === "rp-x"));
    await click(button(/Write 1 version/));
    expect(onBatch).toHaveBeenCalledWith("b1");
    // the page's address catches up with the draft it made
    await act(async () => render("b1"));
    await settle();
    expect(h.get).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[aria-label="Loading Create"]')).toBeNull();
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="X post"]')!.value).toBe("x words");
  });

  it("★keeps what the merchant types in the original while a write is running (only the written channel is replaced)", async () => {
    let finish: (v: unknown) => void = () => undefined;
    h.get.mockResolvedValue(batch());
    h.repurpose.mockImplementation(() => new Promise((r) => { finish = r; }));
    await mount("b1");
    await click(tab(/^X/));
    const write = button(/Write again/);
    await act(async () => { write!.click(); });
    await settle();
    await click(tab(/Facebook/));
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!, `${TEXT} Come early.`);
    await act(async () => finish({ socialPostId: "b1", adaptations: [{ platform: "x" }], blogDrafts: [], failedPlatforms: [] }));
    await settle();
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!.value).toBe(`${TEXT} Come early.`);
  });
});

describe("round 1 review: Schedule and Publish act on what was confirmed", () => {
  it("never saves or sends an empty original: nothing is committed and the merchant is told", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!, "   ");
    await click(button(/^Schedule$/));
    await click(all("button").filter((b) => b.textContent === "Schedule").pop());
    expect(h.save).not.toHaveBeenCalled();
    expect(h.commitPlan).not.toHaveBeenCalled();
    expect(h.toastError).toHaveBeenCalledWith(expect.stringContaining("Write the post first"));
  });

  it("makes the draft first when there is none, so the original can be scheduled, and points the calendar post at it", async () => {
    h.commitPlan.mockResolvedValue({ planId: "p", scheduledItemIds: ["item-fb"], requestId: "r", resolvedTimes: [] });
    await mount();
    await click(button(/^Schedule$/));
    await click(all("button").filter((b) => b.textContent === "Schedule").pop());
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.commitPlan.mock.calls[0]![0].source).toMatchObject({ sourceType: "social_post", sourceRef: "b1" });
    expect(h.record).toHaveBeenCalledWith("b1", "facebook", { state: "scheduled", itemId: "item-fb" });
  });
});

describe("round 1 review: X threads", () => {
  const thread = (parts: string[]) => batch([version("x", { thread: parts })]);

  it("★names the thread part that is over 280 and stops Publish now, whatever the first post says", async () => {
    h.get.mockResolvedValue(thread(["short", "y".repeat(300)]));
    await mount("b1");
    await click(tab(/^X/));
    expect(host.textContent).toContain("Thread part 2 is 300 characters. X allows 280.");
    await click(button(/^Publish now$/));
    expect((all("button").filter((b) => b.textContent === "Publish now").pop() as HTMLButtonElement).disabled).toBe(true);
  });

  it("★edits each part in its own box (a new line stays in the part), adds a part and removes one", async () => {
    h.get.mockResolvedValue(thread(["one", "two"]));
    await mount("b1");
    await click(tab(/^X/));
    const part = (i: number) => host.querySelector<HTMLTextAreaElement>(`#x-thread-${i}`)!;
    expect([part(0).value, part(1).value]).toEqual(["one", "two"]);
    typeInto(part(0), "one\nstill part one");
    expect(part(0).value).toBe("one\nstill part one");
    expect(host.querySelector("#x-thread-2")).toBeNull();
    await click(button(/Add a part/));
    expect(host.querySelector("#x-thread-2")).toBeTruthy();
    await click(button(/Remove part 2/));
    expect(host.querySelector("#x-thread-2")).toBeNull();
    expect(part(1).value).toBe("");
  });
});

describe("round 1 review: sending one version again", () => {
  const failed = [
    { channel: "facebook", itemId: "i-fb", state: "published", message: "" },
    { channel: "x", itemId: "i-x", state: "failed", message: "X refused the post" },
  ];
  async function publishWithXFailed() {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValueOnce({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValueOnce({ planId: "pl", entries: failed });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
  }

  it("★a refused retry shows its reason, the version stays failed (it is not set back to a draft first) and Try again is still there", async () => {
    await publishWithXFailed();
    const { ApiError } = await import("@/lib/api");
    h.commitNow.mockRejectedValueOnce(new ApiError("X_LINKS_OFF", "Posts with links are off for X", 409));
    await viaConfirm(/Try X again/, "Publish now");
    expect(h.commitNow).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain("Posts with links are off for X");
    expect(button(/Try X again/)).toBeTruthy();
    await click(tab(/^X/));
    expect(host.textContent).toContain("Did not go out");
  });

  it("a retry that goes through joins the line: Facebook stays published, X is published, and only the retried channel was sent", async () => {
    await publishWithXFailed();
    h.commitNow.mockResolvedValueOnce({ planId: "pl2", scheduledItemIds: ["i-x2"] });
    h.sendAllNow.mockResolvedValueOnce({ planId: "pl2", entries: [{ channel: "x", itemId: "i-x2", state: "published", message: "" }] });
    await viaConfirm(/Try X again/, "Publish now");
    expect(h.commitNow.mock.calls[1]![0].channels.map((c: { channel: string }) => c.channel)).toEqual(["x"]);
    expect(document.body.textContent).toContain("Everything is published");
    expect(button(/Try X again/)).toBeUndefined();
  });
});

describe("round 1 review: following a queued send", () => {
  it("reads each plan once (all its queued entries together) and keeps going after a failed read", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: [{ channel: "facebook", itemId: "i-fb", state: "queued", message: "" }, { channel: "x", itemId: "i-x", state: "queued", message: "" }] });
    h.refresh.mockRejectedValueOnce(new Error("blip")).mockResolvedValue({ planId: "pl", entries: [{ channel: "facebook", itemId: "i-fb", state: "published", message: "" }, { channel: "x", itemId: "i-x", state: "published", message: "" }] });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    await settle(12);
    expect(h.refresh.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const [arg] of h.refresh.mock.calls) expect(arg.entries).toHaveLength(2);
    expect(document.body.textContent).toContain("Everything is published");
  });
});

describe("round 2 review", () => {
  const failedX = [
    { channel: "facebook", itemId: "i-fb", state: "published", message: "" },
    { channel: "x", itemId: "i-x", state: "failed", message: "X refused the post" },
  ];
  async function publishWithXFailed() {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValueOnce({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValueOnce({ planId: "pl", entries: failedX });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
  }

  it("★a retry whose commit reply was lost keeps its key: pressing Try again again uses the SAME key holder, so a second X post is impossible", async () => {
    await publishWithXFailed();
    h.commitNow.mockRejectedValue(new Error("network"));
    await viaConfirm(/Try X again/, "Publish now");
    await viaConfirm(/Try X again/, "Publish now");
    const [first, second] = [h.commitNow.mock.calls[1]![0], h.commitNow.mock.calls[2]![0]];
    expect(first.keeper).toBe(second.keeper);
    expect(first.fingerprint).toBe(second.fingerprint);
  });

  it("★a write whose read-back fails says the versions were written and charged (never 'not charged') and reads them again on request", async () => {
    await mount();
    await click(button(/^Repurpose$/));
    await click(all('[role="checkbox"]').find((c) => c.id === "rp-x"));
    h.repurpose.mockResolvedValue({ socialPostId: "b1", adaptations: [{ platform: "x" }], blogDrafts: [], failedPlatforms: [] });
    h.get.mockRejectedValueOnce(new Error("down"));
    await click(button(/Write 1 version/));
    expect(document.body.textContent).toContain("written and charged");
    expect(h.toastError.mock.calls.flat().join(" ")).not.toMatch(/not charged/i);
    h.get.mockResolvedValue(batch([version("x")]));
    await click(button(/Load them again/));
    expect(tab(/^X/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("written and charged");
  });

  it("★after 'That is not a Create draft' the page forgets that id: a new draft is made, never a save into the old one", async () => {
    h.get.mockResolvedValue({ id: "old", title: "t", status: "pending_approval", create: null });
    await mount("old");
    expect(document.body.textContent).toContain("That is not a Create draft");
    await click(button(/Try again|Retry/i));
    expect(onBatch).toHaveBeenCalledWith(null);
    await act(async () => render(null));
    await settle();
    await click(button(/^Save draft$/));
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.save.mock.calls.every((c) => c[0] !== "old")).toBe(true);
  });

  it("★an X price that could not be read is said, never 'free', and the box cannot send", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.xQuote.mockRejectedValue(new Error("down"));
    await mount("b1");
    await click(button(/^Publish now$/));
    expect(document.body.textContent).toContain("X price could not be read");
    expect(document.body.textContent).not.toMatch(/as written · free/);
    expect(all("button").filter((b) => b.textContent === "Publish now").pop()!.hasAttribute("disabled")).toBe(true);
  });

  it("★an item that was never confirmed sent (or waits for approval) is NOT recorded: the version stays a draft and can be sent again", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValueOnce({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValueOnce({ planId: "pl", entries: [
      { channel: "facebook", itemId: "i-fb", state: "unsent", message: "We could not confirm it" },
      { channel: "x", itemId: "i-x", state: "waiting", message: "Waiting for approval" },
    ] });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(h.record).not.toHaveBeenCalled();
    await click(tab(/^X/));
    expect(document.body.textContent).not.toContain("Scheduled");
    expect(host.querySelector('textarea[aria-label="X post"]')?.hasAttribute("disabled")).toBe(false);
  });

  it("a channel that needs a reconnect keeps the link to Connected accounts", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValueOnce({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValueOnce({ planId: "pl", entries: [
      { channel: "facebook", itemId: "i-fb", state: "published", message: "" },
      { channel: "x", itemId: "i-x", state: "failed", message: "Reconnect X", reconnect: true },
    ] });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(all("a").some((a) => /Open Connected accounts/.test(a.textContent ?? ""))).toBe(true);
  });

  it("★a LinkedIn account that could not be read is said with a way to retry, not a vague 'choose who posts'", async () => {
    const refetch = vi.fn();
    h.identity.mockReturnValue({ data: undefined, isError: true, refetch });
    h.integrations.mockReturnValue([{ provider: "linkedin_content", connected: true }]);
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(document.body.textContent).toContain("We could not read your LinkedIn account");
    await click(button(/^Try again$/));
    expect(refetch).toHaveBeenCalled();
  });

  it("★continuing a draft takes it at once and nothing makes a second draft while it loads", async () => {
    h.latest.mockResolvedValue({ draft: { id: "d9", updatedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), versions: 2, title: "Plum cake needed six spices and she never measured them at all" } });
    extra = { seedText: "" };
    await mount();
    // the draft exists only as an offer when the box is empty: its first words, when it was saved, All drafts; ★never a version count
    const line = document.querySelector('p[role="status"]');
    expect(line?.textContent).toContain("Continue “Plum cake needed six spices and…”");
    expect(line?.textContent).toMatch(/saved .*ago/);
    expect(line?.textContent).toContain("All drafts");
    expect(line?.textContent).not.toMatch(/version/);
    await click(all("button").find((b) => /^“Plum cake/.test(b.textContent ?? "")));
    expect(onBatch).toHaveBeenCalledWith("d9");
    // REPLOAD: the held draft is not read yet, so the page shows its loading state: there is no Save draft to press, and no second draft is made
    expect(button(/^Save draft$/)).toBeFalsy();
    expect(host.textContent).toContain("Loading Create");
    expect(h.create).not.toHaveBeenCalled();
  });

  it("★a save against a draft that moved says so, reads it again, keeps the typing and sends nothing", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    h.save.mockRejectedValueOnce(new ApiError("CHANGED", "This draft changed in another window.", 409));
    h.get.mockClear();
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(document.body.textContent).toContain("changed in another window");
    expect(h.get).toHaveBeenCalledTimes(1);
    expect(h.commitNow).not.toHaveBeenCalled();
    expect(h.save.mock.calls[0]![1].updatedAt).toBe(T0);
  });

  it("a mark that could not be saved says what happened to THAT version (scheduled, not 'went out')", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitPlan.mockImplementation(async (body: { channels: Array<{ channel: string }> }) => ({ planId: "p", scheduledItemIds: [`item-${body.channels[0]!.channel}`], requestId: "r", resolvedTimes: [] }));
    h.record.mockRejectedValue(new Error("down"));
    await mount("b1");
    await click(button(/^Schedule 2$/));
    await click(all("button").filter((b) => b.textContent === "Schedule 2").pop());
    expect(h.toastError.mock.calls.flat().join(" ")).toMatch(/was scheduled, but its mark/);
    expect(h.toastError.mock.calls.flat().join(" ")).not.toMatch(/went out/);
  });
});

describe("round 2 review: an article is a tab of the draft", () => {
  const article = (over: Record<string, unknown> = {}) => version("wordpress", { text: "Steep it well.\n\nThen wait.", blog: { title: "Tea, properly", html: "<p>Steep it well.</p>" }, whatChanged: "A long article for your site.", ...over });
  it("shows its title and body with Edit and Preview, and schedules through the site's publisher with the title (never a social channel)", async () => {
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    h.get.mockResolvedValue(batch([article()]));
    h.commitPlan.mockImplementation(async () => ({ planId: "p", scheduledItemIds: ["item-wp"], requestId: "r", resolvedTimes: [] }));
    await mount("b1");
    await click(tab(/WordPress/));
    expect((host.querySelector<HTMLInputElement>("#title-wordpress"))!.value).toBe("Tea, properly");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="WordPress article body"]')!.value).toContain("Steep it well.");
    await click(button(/^Preview$/));
    expect(document.body.textContent).toContain("Then wait.");
    await chooseDate();
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    const body = h.commitPlan.mock.calls[0]![0];
    expect(body.channels).toEqual([{ channel: "wordpress", payload: { text: "<p>Steep it well.</p>", channelOptions: { title: "Tea, properly", contentHtml: "<p>Steep it well.</p>" } } }]);
    expect(h.record).toHaveBeenCalledWith("b1", "wordpress", expect.objectContaining({ state: "scheduled" }));
  });

  const site = {
    state: "ready", connectionId: "a".repeat(24), siteUrl: "https://j.example.com/", siteName: "Journal", seoPlugin: "Yoast SEO",
    categories: [{ id: 3, name: "News", parent: "" }, { id: 5, name: "News", parent: "Shop" }], categoriesCut: false, defaultCategory: "News",
    authors: [{ id: 1, name: "Asha", canPages: true }, { id: 7, name: "Meera", canPages: false }], authorsCut: false, defaultAuthorId: 1,
  };
  const openArticle = async (over: Record<string, unknown> = {}) => {
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    h.get.mockResolvedValue(batch([article(over)]));
    await mount("b1");
    await click(tab(/WordPress/));
  };
  const select = (label: string) => all("label").find((l) => l.textContent?.startsWith(label))?.querySelector("select") ?? null;
  const choose = (el: HTMLSelectElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });

  it("publish settings: says it is reading, and Publish waits", async () => {
    h.wpOptions.mockReturnValue(new Promise(() => {}));
    await openArticle();
    expect(document.body.textContent).toContain("Reading your site");
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(true);
  });

  it("publish settings: a failed read is said, with a retry that fills the fields", async () => {
    await openArticle();
    expect(document.body.textContent).toContain("could not be read");
    expect(select("Category")).toBeNull();
    h.wpOptions.mockResolvedValue(site);
    await click(button(/^Try again$/));
    expect(select("Category")).not.toBeNull();
    expect(document.body.textContent).toContain("go to Yoast SEO");
  });

  it("publish settings: an older plugin shows the update note and no settings", async () => {
    h.wpOptions.mockResolvedValue({ state: "old_plugin", connectionId: "a".repeat(24), siteUrl: "https://j.example.com/" });
    await openArticle();
    expect(document.body.textContent).toContain("Update the Peakhour.ai plugin");
    expect(select("Publish as")).toBeNull();
    expect(select("When")).toBeNull();
    expect(button(/^Publish$/)).toBeTruthy();
  });

  it("publish settings: categories are told apart by parent, and a page offers only those who write pages", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    expect([...select("Category")!.options].map((o) => o.textContent)).toEqual(["News", "Shop / News"]);
    expect([...select("Author")!.options].map((o) => o.textContent)).toEqual(["Asha", "Meera"]);
    await choose(select("Publish as")!, "page");
    expect(select("Category")).toBeNull();
    expect([...select("Author")!.options].map((o) => o.textContent)).toEqual(["Asha"]);
  });

  it("publish settings: says a list was cut only when the site says so", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    expect(document.body.textContent).not.toContain("Showing the first");
    await act(async () => root.unmount());
    root = createRoot(host);
    h.wpOptions.mockResolvedValue({ ...site, categoriesCut: true });
    await openArticle();
    expect(document.body.textContent).toContain("Showing the first 200 categories");
    expect(document.body.textContent).not.toContain("authors");
  });

  it("publish settings: a change is saved with its site, another site's choices are dropped, and Publish names the site shown", async () => {
    h.sendAllNow.mockResolvedValue({ planId: "p", entries: [] });
    h.wpOptions.mockResolvedValue(site);
    await openArticle({ blog: { title: "Tea, properly", html: "<p>Steep it well.</p>", publish: { connectionId: "b".repeat(24), categoryId: 9, category: "Elsewhere", authorId: 7, authorName: "Meera" } } });
    await choose(select("Category")!, "5");
    await click(button(/^Save for later$/));
    expect(h.save.mock.calls.at(-1)![1].versions[0].publish).toEqual({ connectionId: "a".repeat(24), category: "News", categoryId: 5 });
    await viaConfirm(/^Publish$/, "Publish now");
    const [c] = h.commitNow.mock.calls[0]![0].channels;
    expect(c).toMatchObject({ connectionId: "a".repeat(24), payload: { channelOptions: { categoryId: 5, authorId: 1 } } });
  });

  it("publish settings: says the authors were cut", async () => {
    h.wpOptions.mockResolvedValue({ ...site, authorsCut: true });
    await openArticle();
    expect(document.body.textContent).toContain("Showing the first 100 authors");
    expect(document.body.textContent).not.toContain("200 categories");
  });

  it("publish settings: a published article says what the site did not take, with both ways to it", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.getItem.mockResolvedValue({ item: { connectionId: "a".repeat(24), publishedAt: "2026-12-26T10:00:00.000Z", externalUrl: "https://j.example.com/?p=42", notTaken: [{ part: "slug", reason: "slug_taken" }] } });
    await openArticle({ state: "published", scheduledItemId: "item-wp" });
    expect(document.body.textContent).toContain("Published on Journal");
    expect(document.body.textContent).toContain("Published, but one thing was not set");
    expect([...host.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(expect.arrayContaining(["https://j.example.com/?p=42", "https://j.example.com/wp-admin/post.php?post=42&action=edit"]));
  });

  it("publish settings: a published article names the site IT went to, not the one an article would go to now", async () => {
    const there = "b".repeat(24);
    h.wpOptions.mockImplementation(async (id?: string) => (id === there ? { ...site, connectionId: there, siteName: "Old Journal" } : site));
    h.getItem.mockResolvedValue({ item: { connectionId: there, publishedAt: "2026-12-26T10:00:00.000Z" } });
    await openArticle({ state: "published", scheduledItemId: "item-wp" });
    expect(document.body.textContent).toContain("Published on Old Journal");
  });

  it("publish settings: what was missed is counted in words, as drawn", async () => {
    h.wpOptions.mockResolvedValue(site);
    for (const [n, words] of [[2, "two things were"], [3, "three things were"], [9, "nine things were"]] as const) {
      h.getItem.mockResolvedValue({ item: { connectionId: "a".repeat(24), notTaken: Array.from({ length: n }, () => ({ part: "tags", reason: "x" })) } });
      await openArticle({ state: "published", scheduledItemId: "item-wp" });
      expect(document.body.textContent).toContain(`Published, but ${words} not set`);
      await act(async () => root.unmount());
      root = createRoot(host);
    }
  });

  it("publish settings: a published article whose entry cannot be read says so, with a retry", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.getItem.mockRejectedValue(new Error("down"));
    await openArticle({ state: "published", scheduledItemId: "item-wp" });
    expect(document.body.textContent).toContain("Could not read what was published.");
    expect(button(/^Try again$/)).toBeTruthy();
  });

  it("publish settings: a saved or default category and a saved author beyond a cut list still show by name", async () => {
    const connectionId = "a".repeat(24);
    h.wpOptions.mockResolvedValue({ ...site, categoriesCut: true, authorsCut: true, defaultCategory: "Zinc" });
    await openArticle(richArticle({ publish: { connectionId, authorId: 900, authorName: "Zara" } }));
    expect(select("Category")!.selectedOptions[0]!.textContent).toBe("Zinc");
    expect(select("Author")!.selectedOptions[0]!.textContent).toBe("Zara");
    await act(async () => root.unmount());
    root = createRoot(host);
    await openArticle(richArticle({ publish: { connectionId, categoryId: 901, category: "Wool" } }));
    expect(select("Category")!.selectedOptions[0]!.textContent).toBe("Wool");
  });

  const lastConfirm = (label: string) => all("button").filter((b) => b.textContent === label).pop() as HTMLButtonElement;

  /** A send that never reached the calendar, whose entry names another site than the one the article goes to now. */
  const openOldSend = async (entry: Record<string, unknown> | null) => {
    h.wpOptions.mockImplementation(async (id?: string) => (id === "b".repeat(24) ? { ...site, connectionId: id, siteUrl: "https://old.example.com/" } : site));
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    window.sessionStorage.setItem("create-sent:b1", JSON.stringify([["wordpress", { planId: "pl", entry: { channel: "wordpress", itemId: "i-wp", state: "unsent", message: "It did not reach the calendar." } }]]));
    if (entry) h.getItem.mockResolvedValue({ item: { connectionId: "b".repeat(24), attemptsCount: 0, ...entry } });
    else h.getItem.mockRejectedValue(new Error("down"));
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    await click(button(/Try WordPress again/));
    await click(lastConfirm("Publish now"));
    expect(h.sendNow).not.toHaveBeenCalled();
    expect(h.commitNow).not.toHaveBeenCalled();
  };

  it.each([
    ["published there", { status: "published" }, "This article was already published on old.example.com. Nothing new was posted on WordPress."],
    ["going out", { status: "in_flight" }, "This article may still be going out to old.example.com. Check it in Calendar before you publish it again."],
    ["queued after a try", { status: "queued", attemptsCount: 1 }, "This article may still be going out to old.example.com. Check it in Calendar before you publish it again."],
    ["not sent yet", { status: "queued" }, "This article is still scheduled for old.example.com. Cancel it in Calendar to publish it on j.example.com. Nothing was posted on WordPress."],
    ["unreadable", null, "We couldn\u2019t check whether this article already went out. Check it in Calendar, then try again."],
  ])("publish settings: an open send that is %s says so and sends nothing", async (_, entry, words) => {
    await openOldSend(entry);
    expect(document.body.textContent).toContain(words);
    if (entry?.status === "published") expect(h.record).toHaveBeenCalledWith("b1", "wordpress", expect.objectContaining({ state: "published" }));
    else expect(h.record).not.toHaveBeenCalled();
  });

  it("publish settings: after a lost reply and a changed site, the whole press is held once and each channel says why", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.commitNow.mockRejectedValue(new Error("network"));
    await openArticle(richArticle());
    await click(button(/^Publish now$/));
    await click(lastConfirm("Publish now"));
    h.wpOptions.mockImplementation(async (id?: string) => (id ? site : { ...site, connectionId: "b".repeat(24), siteUrl: "https://new.example.com/" }));
    await act(async () => void (await qcCurrent.invalidateQueries({ queryKey: ["wp-publish-options"] })));
    await settle();
    await click(button(/^Publish now$/));
    await click(lastConfirm("Publish now"));
    expect(h.commitNow).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("This article may still be going out to j.example.com. Check it in Calendar before you publish it again.");
    expect(document.body.textContent).toContain("We could not confirm whether it was made. Check it in Calendar before you publish it again.");
  });

  const rich = "<h2>Steep</h2><ul><li>Warm the pot</li></ul><p>See <a href=\"https://j.example.com/tea\">our teas</a>.</p>";
  const richArticle = (over: Record<string, unknown> = {}) => ({ blog: { title: "Tea, properly", html: rich, ...over } });
  const sentNow = (n = 0) => h.commitNow.mock.calls[n]![0];

  /** commitNow as the real one does it: the key and body are claimed from the keeper, and the reply is lost. */
  const lostReplies = () => {
    const sent: Array<{ key: string; body: { channels: Array<Record<string, unknown>> } }> = [];
    h.commitNow.mockImplementation(async (a: { fingerprint: string; keeper: { claim: (f: string, make: () => unknown) => never }; channels: unknown }) => {
      sent.push(a.keeper.claim(a.fingerprint, () => ({ channels: a.channels })));
      throw new Error("network");
    });
    return sent;
  };
  const publishArticle = () => viaConfirm(/^Publish$/, "Publish now");
  const reread = async () => {
    await act(async () => void (await qcCurrent.invalidateQueries({ queryKey: ["wp-publish-options"] })));
    await settle();
  };
  const notSure = "We could not confirm whether it was made. Check it in Calendar before you publish it again.";
  const promises = () => expect(document.body.textContent).not.toContain("will not make a second post");

  it("lost reply A: a site read that succeeds in between does not change what is sent again", async () => {
    const sent = lostReplies();
    await openArticle(richArticle());
    await publishArticle();
    promises();
    h.wpOptions.mockResolvedValue(site);
    await reread();
    await publishArticle();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it("lost reply B: the site's default author changing does not change what is sent again, for any channel of the press", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = lostReplies();
    await openArticle(richArticle());
    await click(button(/^Publish now$/));
    await click(lastConfirm("Publish now"));
    h.wpOptions.mockResolvedValue({ ...site, defaultAuthorId: 7, defaultCategory: "Other" });
    await reread();
    await click(button(/^Publish now$/));
    await click(lastConfirm("Publish now"));
    expect(sent).toHaveLength(2);
    expect(sent[0]!.body.channels.length).toBeGreaterThan(1);
    expect(sent[1]).toEqual(sent[0]);
    promises();
  });

  it("lost reply B: a setting the merchant changed holds the article once and sends nothing", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = lostReplies();
    await openArticle(richArticle());
    await publishArticle();
    await choose(select("Category")!, "5");
    await publishArticle();
    expect(sent).toHaveLength(1);
    expect(document.body.textContent).toContain(notSure);
    promises();
    await publishArticle();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.key).not.toBe(sent[0]!.key);
  });

  it("lost reply C: a changed site, then Schedule, schedules nothing", async () => {
    h.wpOptions.mockResolvedValue(site);
    lostReplies();
    await openArticle(richArticle());
    await publishArticle();
    h.wpOptions.mockImplementation(async (id?: string) => (id ? site : { ...site, connectionId: "b".repeat(24), siteUrl: "https://new.example.com/" }));
    await reread();
    await chooseDate();
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("This article may still be going out to j.example.com. Check it in Calendar before you publish it again.");
  });

  it("a lost Schedule is sent again exactly, and promises nothing", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockRejectedValue(new Error("network"));
    await openArticle(richArticle());
    await chooseDate();
    await viaConfirm(/^Publish$/, "Schedule");
    promises();
    expect(document.body.textContent).toContain("We could not confirm it was scheduled. Check it in Calendar before you publish it again.");
    h.wpOptions.mockResolvedValue({ ...site, defaultAuthorId: 7 });
    await reread();
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    expect(h.commitPlan.mock.calls[1]).toEqual(h.commitPlan.mock.calls[0]);
  });

  it("a lost Schedule resent after its time has passed is not sent", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockRejectedValue(new Error("network"));
    await openArticle(richArticle());
    await chooseDate();
    await viaConfirm(/^Publish$/, "Schedule");
    await click(button(/^Publish$/));
    // the box was opened in time and confirmed late
    vi.setSystemTime(Date.now() + 60 * 86_400_000);
    try {
      await click(all("button").filter((b) => b.textContent === "Schedule").pop());
      expect(h.commitPlan).toHaveBeenCalledTimes(1);
      expect(document.body.textContent).toContain("That time has passed. We could not confirm whether it was made. Check it in Calendar before you publish it again.");
    } finally {
      vi.useRealTimers();
    }
  });

  const leftBehind = "Only the title and text go with it. The category, author, date and other publish settings are not kept.";
  it("Needs your OK: says what is left behind only when something was chosen for a WordPress article", async () => {
    const offline = async (versions: Array<Record<string, unknown>>, name: RegExp) => {
      h.integrations.mockReturnValue([]);
      h.get.mockResolvedValue(batch(versions));
      await mount("b1");
      await click(tab(name));
      expect(button(/Send to Needs your OK/)).toBeTruthy();
      const said = document.body.textContent!.includes(leftBehind);
      await act(async () => root.unmount());
      root = createRoot(host);
      return said;
    };
    expect(await offline([article(richArticle({ publish: { category: "News" } }))], /WordPress/)).toBe(true);
    expect(await offline([article(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }))], /WordPress/)).toBe(true);
    expect(await offline([article({ ...richArticle(), mediaUrls: ["https://cdn.example.com/a.jpg"] })], /WordPress/)).toBe(true);
    expect(await offline([article(richArticle())], /WordPress/)).toBe(false);
    expect(await offline([version("shopify", { mediaUrls: ["https://cdn.example.com/a.jpg"], blog: { title: "Tea", html: rich } })], /Shopify/)).toBe(false);
  });

  /** The page closed or reloaded, and the draft opened again. */
  const reopen = async (over: Record<string, unknown>) => {
    await act(async () => root.unmount());
    root = createRoot(host);
    await openArticle(over);
  };
  /** commitNow claims its request like the real one; what happens to the reply is the caller's. */
  const commits = (reply: () => Promise<unknown>) => {
    const sent: Array<{ key: string; body: { channels: Array<Record<string, unknown>> } }> = [];
    h.commitNow.mockImplementation((a: { fingerprint: string; keeper: { claim: (f: string, make: () => unknown) => never }; channels: unknown }) => {
      sent.push(a.keeper.claim(a.fingerprint, () => ({ channels: a.channels })));
      return reply();
    });
    return sent;
  };
  const never = () => new Promise<never>(() => {});
  const pageSchedule = async () => {
    await click(button(/^Schedule( \d+)?$/));
    await click(lastConfirm("Schedule"));
  };
  const pagePublish = async () => {
    await click(button(/^Publish now$/));
    await click(lastConfirm("Publish now"));
  };

  it("reload while Publish is in flight: the same request is sent again", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = commits(never);
    await openArticle(richArticle());
    await publishArticle();
    h.wpOptions.mockResolvedValue({ ...site, defaultAuthorId: 7 });
    await reopen(richArticle());
    await publishArticle();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it("reload while the posts are going out: the same request is sent again", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = commits(async () => ({ planId: "p", entries: [] }));
    h.sendAllNow.mockImplementation(never);
    await openArticle(richArticle());
    await publishArticle();
    h.wpOptions.mockResolvedValue({ ...site, defaultAuthorId: 7 });
    await reopen(richArticle());
    await publishArticle();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it("reload while Schedule is in flight: the same request is sent again", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockImplementation(never);
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    h.wpOptions.mockResolvedValue({ ...site, defaultAuthorId: 7 });
    await reopen(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    expect(h.commitPlan.mock.calls[1]).toEqual(h.commitPlan.mock.calls[0]);
  });

  it("a refused request is not kept", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockResolvedValue(site);
    commits(async () => { throw new ApiError("BAD_REQUEST", "No", 400); });
    await openArticle(richArticle());
    await publishArticle();
    expect(window.sessionStorage.getItem("create-lost:b1")).toBeNull();
  });

  it("an article left out because the site could not be read keeps its unanswered request", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = commits(async () => { throw new Error("network"); });
    await openArticle(richArticle());
    await pagePublish();
    h.wpOptions.mockRejectedValue(new Error("down"));
    await reread();
    await pagePublish();
    h.wpOptions.mockResolvedValue(site);
    await reread();
    await publishArticle();
    expect(sent).toHaveLength(1);
    expect(document.body.textContent).toContain(notSure);
  });

  it("page Schedule that leaves the undated article out keeps its unanswered request", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = commits(async () => { throw new Error("network"); });
    await openArticle(richArticle());
    await pagePublish();
    await pageSchedule();
    await publishArticle();
    expect(sent).toHaveLength(1);
    expect(h.commitPlan).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(notSure);
  });

  const plan = (over: Record<string, unknown> = {}) => ({ source: { sourceType: "social_post", sourceRef: "b1" }, status: "active", channels: [{ channel: "wordpress" }], ...over });
  const calendarHas = (...plans: unknown[]) => h.listPlans.mockResolvedValue({ plans, nextCursor: null });
  const published = async () => {
    h.wpOptions.mockResolvedValue(site);
    h.sendAllNow.mockResolvedValue({ planId: "p", entries: [] });
    const sent = commits(async () => ({ planId: "p", entries: [] }));
    await openArticle(richArticle());
    await publishArticle();
    return sent;
  };

  it("no record here but the calendar has this draft's post: held once, then it goes", async () => {
    calendarHas(plan());
    const sent = await published();
    expect(sent).toHaveLength(0);
    expect(document.body.textContent).toContain(notSure);
    await publishArticle();
    expect(sent).toHaveLength(1);
    const q = h.listPlans.mock.calls[0]![0];
    expect(q.limit).toBe(200);
    expect(Math.round((q.to.getTime() - q.from.getTime()) / 86_400_000)).toBe(456);
  });

  it("a cancelled or failed post, or another draft's, does not hold", async () => {
    calendarHas(plan({ status: "cancelled" }), plan({ status: "failed_all" }), plan({ source: { sourceRef: "other" } }), plan({ channels: [{ channel: "x" }] }));
    expect(await published()).toHaveLength(1);
    expect(h.listPlans).toHaveBeenCalledTimes(1);
  });

  it("the look follows the cursor", async () => {
    h.listPlans.mockResolvedValueOnce({ plans: [], nextCursor: "c1" }).mockResolvedValue({ plans: [plan({ status: "completed" })], nextCursor: null });
    expect(await published()).toHaveLength(0);
    expect(h.listPlans.mock.calls[1]![0].cursor).toBe("c1");
  });

  it("a calendar that cannot be read is said, and the next press goes", async () => {
    h.listPlans.mockRejectedValue(new Error("down"));
    const sent = await published();
    expect(sent).toHaveLength(0);
    expect(document.body.textContent).toContain("We couldn\u2019t check whether this article already went out. Check it in Calendar, then try again.");
    await publishArticle();
    expect(sent).toHaveLength(1);
  });

  it("Schedule asks the calendar too", async () => {
    calendarHas(plan());
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockResolvedValue({ planId: "p", scheduledItemIds: ["i"], requestId: "r", resolvedTimes: [] });
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).not.toHaveBeenCalled();
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
  });

  it("a press with no WordPress article never asks the calendar", async () => {
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-x"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: [] });
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    await pagePublish();
    expect(h.commitNow).toHaveBeenCalledTimes(1);
    expect(h.listPlans).not.toHaveBeenCalled();
  });

  it("a site that changed while another tab was open is not sent unseen", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.sendAllNow.mockResolvedValue({ planId: "p", entries: [] });
    const sent = commits(async () => ({ planId: "p", entries: [] }));
    await openArticle(richArticle());
    await click(tab(/Facebook/));
    h.wpOptions.mockResolvedValue({ ...site, connectionId: "b".repeat(24), siteUrl: "https://new.example.com/", defaultCategory: "Other" });
    await reread();
    await pagePublish();
    expect(sent[0]!.body.channels.map((c) => c.channel)).toEqual(["facebook"]);
    expect(document.body.textContent).toContain("Your site\u2019s settings changed. Check them, then press again.");
    await click(tab(/WordPress/));
    await publishArticle();
    expect(sent[1]!.body.channels[0]).toMatchObject({ channel: "wordpress", connectionId: "b".repeat(24) });
  });

  it("a sign-in refusal of the repeat does not say nothing was published", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockResolvedValue(site);
    let n = 0;
    commits(async () => { throw n++ === 0 ? new Error("network") : new ApiError("UNAUTHORIZED", "Sign in again", 401); });
    await openArticle(richArticle());
    await publishArticle();
    expect(document.body.textContent).not.toContain("Nothing was published");
    await publishArticle();
    expect(document.body.textContent).toContain(`Sign in again. ${notSure}`);
    expect(document.body.textContent).not.toContain("Nothing was published");
  });

  it("an article left out of the request has nothing held for it", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    h.get.mockResolvedValue(batch([article({ blog: { title: "", html: rich } })]));
    commits(async () => { throw new Error("network"); });
    const box: { s: Session | null } = { s: null };
    function Probe() {
      const s = useCreateSession({ seedText: "", batchParam: "b1", onBatch, channel: null });
      useEffect(() => { box.s = s; });
      return null;
    }
    qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await act(async () => root.render(<QueryClientProvider client={qcCurrent}><Probe /></QueryClientProvider>));
    await settle();
    await act(async () => void (await box.s!.publish(["facebook", "wordpress"])));
    expect(h.commitNow.mock.calls[0]![0].channels.map((c: { channel: string }) => c.channel)).toEqual(["facebook"]);
    expect(window.sessionStorage.getItem("create-lost:b1")).toBeNull();
  });

  /** A Schedule whose reply was lost, pressed again: the api answers with the first post. */
  const scheduleTwice = async () => {
    h.wpOptions.mockResolvedValue(site);
    const made = (id: string) => ({ planId: "p", scheduledItemIds: [id], requestId: "r", resolvedTimes: [] });
    h.commitPlan.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(made("item-old")).mockResolvedValue(made("item-new"));
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    await viaConfirm(/^Publish$/, "Schedule");
  };
  const recordedItems = () => h.record.mock.calls.map((c) => c[2].itemId);

  it.each(["cancelled", "skipped", "failed"])("a repeated Schedule whose post was %s is sent anew, not called scheduled", async (status) => {
    h.getItem.mockResolvedValue({ item: { status } });
    await scheduleTwice();
    expect(h.commitPlan).toHaveBeenCalledTimes(3);
    const keys = h.commitPlan.mock.calls.map((c) => c[1].idempotencyKey);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(recordedItems()).toEqual(["item-new"]);
  });

  it("a repeated Schedule whose post cannot be read is not called scheduled", async () => {
    h.getItem.mockRejectedValue(new Error("down"));
    await scheduleTwice();
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    expect(recordedItems()).toEqual([]);
    expect(document.body.textContent).toContain("We could not confirm it was scheduled. Check it in Calendar before you publish it again.");
    expect(window.sessionStorage.getItem("create-lost:b1")).not.toBeNull();
  });

  it("a hold nobody saw is not used up: leaving the draft before the calendar answers warns again", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = commits(never);
    const found = { plans: [plan()], nextCursor: null };
    let answer!: (v: unknown) => void;
    h.listPlans.mockImplementationOnce(() => new Promise((r) => { answer = r; })).mockResolvedValue(found);
    await openArticle(richArticle());
    h.get.mockImplementation(async (id: string) => ({ ...batch([article(richArticle())]), id }));
    await publishArticle();
    await act(async () => render("b2"));
    await settle();
    await act(async () => answer(found));
    await settle();
    await act(async () => render("b1"));
    await settle();
    await click(tab(/WordPress/));
    await publishArticle();
    expect(sent).toHaveLength(0);
    expect(document.body.textContent).toContain(notSure);
  });

  it("a key sent before is a repeat: a sign-in refusal of it keeps the request and claims nothing", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockResolvedValue(site);
    let n = 0;
    const sent = commits(async () => { throw n++ === 0 ? new Error("network") : new ApiError("UNAUTHORIZED", "Sign in again", 401); });
    await openArticle(richArticle());
    await publishArticle();
    await choose(select("Category")!, "5");
    await publishArticle();
    await choose(select("Category")!, "3");
    await publishArticle();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.key).toBe(sent[0]!.key);
    expect(document.body.textContent).not.toContain("Nothing was published");
    expect(window.sessionStorage.getItem("create-lost:b1")).not.toBeNull();
  });

  const failedVersion = { state: "failed", scheduledItemId: "item-f", failReason: "The site refused it." };
  const failedPlan = plan({ _id: "pf", createdAt: "2026-12-20T10:00:00.000Z", status: "completed", channels: [{ channel: "x" }, { channel: "wordpress" }] });
  const tryAgain = async (...plans: unknown[]) => {
    h.getItem.mockResolvedValue({ item: { status: "failed", planId: "pf" } });
    calendarHas(...plans);
    h.wpOptions.mockResolvedValue(site);
    h.sendAllNow.mockResolvedValue({ planId: "p", entries: [] });
    const sent = commits(async () => ({ planId: "p", entries: [] }));
    await openArticle({ ...richArticle(), ...failedVersion });
    await publishArticle();
    return sent;
  };

  const older = plan({ _id: "p0", createdAt: "2026-12-19T10:00:00.000Z" });
  const itemsAre = (status: string) => h.listItems.mockResolvedValue({ items: [{ channel: "x", status: "published" }, { channel: "wordpress", status }] });

  it("trying a version that is known to have failed is not held for its own post, or an older one that failed too", async () => {
    itemsAre("failed");
    expect(await tryAgain(older, failedPlan)).toHaveLength(1);
    expect(document.body.textContent).not.toContain(notSure);
    expect(h.listItems.mock.calls.map((c) => c[0].planId)).toEqual(["p0"]);
  });

  it.each(["published", "queued"])("an older post that is %s still holds a failed version once", async (status) => {
    itemsAre(status);
    expect(await tryAgain(older, failedPlan)).toHaveLength(0);
    expect(document.body.textContent).toContain(notSure);
  });

  it("a post made at the same moment as the failed one still holds", async () => {
    expect(await tryAgain(failedPlan, plan({ _id: "p2", createdAt: "2026-12-20T10:00:00.000Z" }))).toHaveLength(0);
  });

  it("after a cancelled Schedule the calendar is looked at before the new send", async () => {
    h.getItem.mockResolvedValue({ item: { status: "cancelled", planId: "p-old" } });
    calendarHas();
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockRejectedValueOnce(new Error("network")).mockResolvedValue({ planId: "p", scheduledItemIds: ["item-old"], requestId: "r", resolvedTimes: [] });
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    // another tab or device scheduled it meanwhile
    calendarHas(plan({ _id: "p-other", createdAt: "2026-12-27T10:00:00.000Z" }));
    await viaConfirm(/^Publish$/, "Schedule");
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain(notSure);
  });

  it("signed out twice, with nothing ever lost, never says Not confirmed", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockResolvedValue(site);
    commits(async () => { throw new ApiError("UNAUTHORIZED", "Sign in again", 401); });
    await openArticle(richArticle());
    await publishArticle();
    await publishArticle();
    expect(document.body.textContent).toContain("Nothing was published.");
    expect(document.body.textContent).not.toContain("Not confirmed");
    expect(window.sessionStorage.getItem("create-lost:b1")).toBeNull();
  });

  it("signed out twice on Schedule keeps nothing and claims no doubt", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockRejectedValue(new ApiError("UNAUTHORIZED", "Sign in again", 401));
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    await viaConfirm(/^Publish$/, "Schedule");
    expect(document.body.textContent).not.toContain("could not confirm");
    expect(window.sessionStorage.getItem("create-lost:b1")).toBeNull();
  });

  it("an item read that never answers is given up after 15 seconds, and the request is kept", async () => {
    h.getItem.mockImplementation(never);
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockRejectedValueOnce(new Error("network")).mockResolvedValue({ planId: "p", scheduledItemIds: ["item-old"], requestId: "r", resolvedTimes: [] });
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    await viaConfirm(/^Publish$/, "Schedule");
    await click(button(/^Publish$/));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await act(async () => {
        all("button").filter((b) => b.textContent === "Schedule").pop()!.click();
        await vi.advanceTimersByTimeAsync(16_000);
      });
    } finally {
      vi.useRealTimers();
    }
    await settle();
    expect(document.body.textContent).toContain("We could not confirm it was scheduled. Check it in Calendar before you publish it again.");
    expect(h.record).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem("create-lost:b1")).not.toBeNull();
  });

  it("a repeated Schedule that finds the post already published says published, not scheduled", async () => {
    h.getItem.mockResolvedValue({ item: { status: "published" } });
    await scheduleTwice();
    expect(h.toastSuccess.mock.calls.map((c) => c[0])).toEqual(["Published to WordPress. They are live and on your calendar."]);
  });

  it("a version marked failed is still held for a post made after the failed one", async () => {
    expect(await tryAgain(failedPlan, plan({ _id: "p2", createdAt: "2026-12-21T10:00:00.000Z" }))).toHaveLength(0);
    expect(document.body.textContent).toContain(notSure);
  });

  it("a lost Schedule, then Publish now, is held", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.commitPlan.mockRejectedValue(new Error("network"));
    await openArticle(richArticle());
    await chooseDate();
    await viaConfirm(/^Publish$/, "Schedule");
    const when = [...document.querySelectorAll("select")].find((x) => x.textContent?.includes("Choose a date and time"))!;
    await choose(when, "now");
    await publishArticle();
    expect(h.commitNow).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(notSure);
  });

  it("after a reload in the same tab the lost request is still the one sent again", async () => {
    h.wpOptions.mockResolvedValue(site);
    const sent = lostReplies();
    await openArticle(richArticle());
    await publishArticle();
    await act(async () => root.unmount());
    root = createRoot(host);
    h.wpOptions.mockResolvedValue({ ...site, defaultAuthorId: 7 });
    await openArticle(richArticle());
    await publishArticle();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it("a read in the background takes no button away, and a press during it waits for it", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.sendAllNow.mockResolvedValue({ planId: "p", entries: [] });
    await openArticle(richArticle());
    let done!: (v: unknown) => void;
    h.wpOptions.mockImplementation(() => new Promise((r) => { done = r; }));
    await act(async () => void qcCurrent.invalidateQueries({ queryKey: ["wp-publish-options"] }));
    await settle();
    expect(document.body.textContent).not.toContain("Reading your site");
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(false);
    await publishArticle();
    expect(h.commitNow).not.toHaveBeenCalled();
    await act(async () => done({ ...site, defaultAuthorId: 7 }));
    await settle();
    expect(h.commitNow).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Your site\u2019s settings changed. Check them, then press again.");
  });

  it("publish settings: changing only a setting sends the writer's headings, lists and links", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.sendAllNow.mockResolvedValue({ planId: "p", entries: [] });
    await openArticle(richArticle());
    await choose(select("Category")!, "5");
    await viaConfirm(/^Publish$/, "Publish now");
    expect(sentNow().channels[0].payload.channelOptions).toMatchObject({ contentHtml: rich, categoryId: 5 });
  });

  it("publish settings: after a lost reply the second press sends the same body, so no second post", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.commitNow.mockRejectedValue(new Error("network"));
    await openArticle(richArticle());
    await choose(select("Category")!, "5");
    await viaConfirm(/^Publish$/, "Publish now");
    await viaConfirm(/^Publish$/, "Publish now");
    expect(h.commitNow).toHaveBeenCalledTimes(2);
    expect(sentNow(1).fingerprint).toBe(sentNow(0).fingerprint);
    expect(sentNow(1).channels[0].payload.channelOptions.contentHtml).toBe(rich);
  });

  it("publish settings: a saved category waits for the site to be read, on the page's Publish now too", async () => {
    await openArticle(richArticle({ publish: { connectionId: "a".repeat(24), categoryId: 5, category: "News" } }));
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(true);
    await click(button(/^Publish now$/));
    // the other channels go; the box says which one stays and why
    expect((all("button").filter((b) => b.textContent === "Publish now").pop() as HTMLButtonElement).disabled).toBe(false);
    expect(document.body.textContent).toContain("The article for WordPress is left out. Your site\u2019s settings could not be read.");
  });

  const twoSites = "This business has more than one WordPress site, so this article can\u2019t be published from here yet.";

  it("publish settings: two sites and none picked for the article holds it, with no useless retry", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockRejectedValue(new ApiError("AMBIGUOUS_CONNECTION", "x", 400));
    await openArticle();
    expect(document.body.textContent).toContain(twoSites);
    expect(button(/^Try again$/)).toBeFalsy();
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(true);
    expect(h.wpOptions.mock.calls.every((c) => c[0] === undefined)).toBe(true);
  });

  it("publish settings: two sites and one picked for the article reads and names that site", async () => {
    const { ApiError } = await import("@/lib/api");
    const picked = "b".repeat(24);
    h.wpOptions.mockImplementation(async (id?: string) => {
      if (id === picked) return { ...site, connectionId: picked, siteName: "Second" };
      throw new ApiError("AMBIGUOUS_CONNECTION", "x", 400);
    });
    await openArticle(richArticle({ publish: { connectionId: picked, categoryId: 5, category: "News" } }));
    expect(document.body.textContent).toContain("Goes to Second on WordPress");
    expect(document.body.textContent).not.toContain(twoSites);
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("publish settings: two sites and the picked one gone holds the article as none picked", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockImplementation(async (id?: string) => {
      throw new ApiError(id ? "CHANNEL_NOT_CONNECTED" : "AMBIGUOUS_CONNECTION", "x", 400);
    });
    await openArticle(richArticle({ publish: elsewhere }));
    expect(document.body.textContent).toContain(twoSites);
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(true);
  });

  const lostMain = "Peakhour cannot publish to your main blog right now.";

  it("publish settings: a lost main blog is said in the api's words, not as a site that could not be read", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockRejectedValue(new ApiError("MAIN_BLOG_DISCONNECTED", lostMain, 409));
    await openArticle();
    expect(document.body.textContent).toContain(lostMain);
    expect(document.body.textContent).not.toContain("could not be read");
    expect(button(/^Try again$/)).toBeFalsy();
    expect((button(/^Publish$/) as HTMLButtonElement).disabled).toBe(true);
  });

  it("publish settings: with the main blog lost, the site picked for the article is still read", async () => {
    const { ApiError } = await import("@/lib/api");
    const picked = "b".repeat(24);
    h.wpOptions.mockImplementation(async (id?: string) => {
      if (id === picked) return { ...site, connectionId: picked, siteName: "Second" };
      throw new ApiError("MAIN_BLOG_DISCONNECTED", lostMain, 409);
    });
    await openArticle(richArticle({ publish: { connectionId: picked, categoryId: 5, category: "News" } }));
    expect(document.body.textContent).toContain("Goes to Second on WordPress");
    expect(document.body.textContent).not.toContain(lostMain);
  });

  it("publish settings: page-level Schedule takes the article only with a date chosen on its tab, and never with an older plugin", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    const count = () => button(/^Schedule( \d+)?$/)!.textContent;
    const without = count();
    await choose(select("When")!, "at");
    expect(count()).not.toBe(without);
    await click(tab(/original/));
    await click(tab(/WordPress/));
    expect(select("When")!.value).toBe("at");
    await click(button(/^Save for later$/));
    expect(h.save.mock.calls.at(-1)![1].versions[0].plannedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    await choose(select("When")!, "now");
    expect(count()).toBe(without);
  });

  it("publish settings: the main image can only be a picture", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    expect(h.mainImagePicker).toHaveBeenLastCalledWith(expect.objectContaining({ destination: { kind: "page", use: "photo" }, single: true }));
  });

  it("publish settings: with an older plugin the article is still scheduled, at a date its tab shows", async () => {
    h.wpOptions.mockResolvedValue({ state: "old_plugin", connectionId: "a".repeat(24), siteUrl: "https://j.example.com/" });
    h.commitPlan.mockResolvedValue({ planId: "p", scheduledItemIds: ["item-wp"], requestId: "r", resolvedTimes: [] });
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    expect(host.querySelector<HTMLInputElement>("#time-wordpress")!.value).toBe(`${NEXT_WEEK}T10:30`);
    await viaConfirm(/Schedule only this/, "Schedule");
    const body = h.commitPlan.mock.calls[0]![0];
    expect(body.canonicalScheduledAtUtc).toBe(`${NEXT_WEEK}T05:00:00.000Z`);
    expect(body.channels[0].payload.channelOptions).toEqual({ title: "Tea, properly", contentHtml: rich });
    expect(document.body.textContent).not.toContain("Update the Peakhour.ai plugin to use these settings.");
  });

  it("publish settings: a newer plugin has one date control, in the settings", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle(richArticle());
    expect(host.querySelector("#time-wordpress")).toBeNull();
    expect(button(/Schedule only this/)).toBeUndefined();
  });

  it("publish settings: after another window saved, the title typed here stays and the other window's settings are kept", async () => {
    const { ApiError } = await import("@/lib/api");
    h.wpOptions.mockResolvedValue(site);
    await openArticle(richArticle({ publish: { slug: "first" } }));
    h.get.mockResolvedValue(batch([article(richArticle({ publish: { slug: "theirs" } }))]));
    h.save.mockRejectedValueOnce(new ApiError("CHANGED", "changed", 409));
    const titleBox = host.querySelector<HTMLInputElement>("#title-wordpress")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(titleBox, "Typed here");
      titleBox.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button(/^Save for later$/));
    await click(button(/^Save for later$/));
    expect(h.save.mock.calls.at(-1)![1].versions[0]).toMatchObject({ title: "Typed here", publish: { slug: "theirs" } });
  });

  const elsewhere = { connectionId: "b".repeat(24), categoryId: 9, category: "Elsewhere", authorId: 7, authorName: "Meera" };
  const moved = "This article now goes to Journal";

  it("publish settings: a changed site is said above the fields, and the other site's choice stays stored until a save", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle(richArticle({ publish: elsewhere }));
    expect(document.body.textContent).toContain(moved);
    expect(document.body.textContent).toContain("Check the author and category, because your earlier choices were for another site.");
    await click(button(/^Save for later$/));
    expect(h.save.mock.calls.at(-1)![1].versions[0].publish).toEqual({ connectionId: "a".repeat(24), category: "News", categoryId: 3, authorId: 1, authorName: "Asha" });
    expect(document.body.textContent).not.toContain(moved);
  });

  it("publish settings: the page's Publish now does not get past an unseen changed-site message, and does once the tab was opened", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    h.get.mockResolvedValue(batch([article(richArticle({ publish: elsewhere }))]));
    await mount("b1");
    const confirm = () => all("button").filter((b) => b.textContent === "Publish now").pop() as HTMLButtonElement;
    await click(button(/^Publish now$/));
    expect(document.body.textContent).toContain(`The article for Journal is left out. ${moved}. Check the author and category`);
    expect(document.body.textContent).toContain("Publish 1 version now?");
    await click(button(/^Publish now$/));
    await click(tab(/WordPress/));
    await click(button(/^Publish now$/));
    expect(document.body.textContent).not.toContain("is left out");
    expect(confirm().disabled).toBe(false);
  });

  it("publish settings: an edit saved by leaving the article keeps the other site's choice, so going back to that site restores it", async () => {
    h.wpOptions.mockResolvedValue({ ...site, connectionId: elsewhere.connectionId, categories: [{ id: 9, name: "Elsewhere" }] });
    await openArticle(richArticle({ publish: elsewhere }));
    expect(document.body.textContent).not.toContain(moved);
    await click(button(/^Save for later$/));
    expect(h.save.mock.calls.at(-1)![1].versions[0].publish).toEqual(elsewhere);
  });


  it("publish settings: with WordPress disconnected, a saved category does not stop the article going to Needs your OK", async () => {
    h.integrations.mockReturnValue([]);
    h.get.mockResolvedValue(batch([article(richArticle({ publish: elsewhere }))]));
    await mount("b1");
    await click(tab(/WordPress/));
    expect((button(/^Send to Needs your OK$/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("publish settings: a read in the background disables nothing, and a failed one does", async () => {
    const { focusManager } = await import("@tanstack/react-query");
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    const publish = () => button(/^Publish$/) as HTMLButtonElement;
    expect(publish().disabled).toBe(false);
    const again = async () => {
      await act(async () => focusManager.setFocused(false));
      await act(async () => focusManager.setFocused(true));
      await settle();
    };
    h.wpOptions.mockReturnValue(new Promise(() => {}));
    await again();
    expect(publish().disabled).toBe(false); // a press made now waits for the read (below)
    await act(async () => qcCurrent.cancelQueries({ queryKey: ["wp-publish-options"] }));
    h.wpOptions.mockRejectedValue(new Error("down"));
    await again();
    expect(publish().disabled).toBe(true);
    expect(document.body.textContent).toContain("could not be read");
    focusManager.setFocused(undefined);
  });

  it("publish settings: an article with no title is left out of the page's Publish now, and the rest go", async () => {
    h.wpOptions.mockResolvedValue(site);
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    h.get.mockResolvedValue(batch([article({ blog: { title: "", html: "<p>x</p>" } })]));
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-fb"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: [] });
    await mount("b1");
    await click(button(/^Publish now$/));
    expect(document.body.textContent).toContain("The article for Journal is left out. Give the article a title.");
    await click(lastConfirm("Publish now"));
    expect(h.commitNow.mock.calls[0]![0].channels.map((c: { channel: string }) => c.channel)).toEqual(["facebook"]);
  });

  it("publish settings: page-level Schedule says why an article with no date stays", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    await click(button(/^Schedule( \d+)?$/));
    expect(document.body.textContent).toContain("The article for Journal is left out. Choose a date for it in its settings first.");
  });

  it("publish settings: a changed site is said on an older plugin too, when a category or author had been chosen", async () => {
    h.wpOptions.mockResolvedValue({ state: "old_plugin", connectionId: "a".repeat(24), siteUrl: "https://j.example.com/" });
    await openArticle(richArticle({ publish: elsewhere }));
    expect(document.body.textContent).toContain("This article now goes to j.example.com");
  });

  it("publish settings: a setting or a date is not 'your words'", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle();
    await choose(select("Publish as")!, "page");
    await choose(select("When")!, "at");
    expect(document.body.textContent).not.toContain("You edited this version");
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="WordPress article body"]')!, "My own words.");
    await settle();
    expect(document.body.textContent).toContain("You edited this version");
  });

  it("publish settings: an unsent send is not repeated to the site it was made for, once the article goes elsewhere", async () => {
    // the send's own entry names the old site, the draft goes to the new one
    h.wpOptions.mockImplementation(async (id?: string) => (id === "b".repeat(24) ? { ...site, connectionId: id, siteUrl: "https://old.example.com/" } : site));
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    window.sessionStorage.setItem("create-sent:b1", JSON.stringify([["wordpress", { planId: "pl", entry: { channel: "wordpress", itemId: "i-wp", state: "unsent", message: "It did not reach the calendar." } }]]));
    h.getItem.mockResolvedValue({ item: { connectionId: "b".repeat(24), status: "queued", attemptsCount: 0 } });
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    await click(button(/Try WordPress again/));
    await click(lastConfirm("Publish now"));
    expect(h.sendNow).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("This article is still scheduled for old.example.com. Cancel it in Calendar to publish it on j.example.com. Nothing was posted on WordPress.");
  });

  it("publish settings: a saved date is shown again", async () => {
    h.wpOptions.mockResolvedValue(site);
    await openArticle(richArticle({ plannedAt: `${NEXT_WEEK}T05:00:00.000Z` }));
    expect(select("When")!.value).toBe("at");
    expect(host.querySelector<HTMLInputElement>("#wp-time")!.value).toBe(`${NEXT_WEEK}T10:30`);
  });

  it("publish settings: a title typed while a save is in flight is not marked saved", async () => {
    h.wpOptions.mockResolvedValue(site);
    let done!: (v: unknown) => void;
    h.save.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    await openArticle();
    await choose(select("Category")!, "5");
    await click(button(/^Save for later$/));
    const titleBox = host.querySelector<HTMLInputElement>("#title-wordpress")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(titleBox, "Typed meanwhile");
      titleBox.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => done({ id: "b1", edited: [], updatedAt: T1 }));
    await click(button(/^Save for later$/));
    expect(h.save.mock.calls.at(-1)![1].versions[0].title).toBe("Typed meanwhile");
  });

  it("publish settings: what was published could not be read is said, with a retry", async () => {
    h.getItem.mockRejectedValue(new Error("down"));
    await openArticle({ state: "published", scheduledItemId: "item-wp" });
    expect(document.body.textContent).toContain("Could not read what was published");
    expect(button(/^Try again$/)).toBeTruthy();
  });

  it("saves an edited title with the words", async () => {
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    await click(tab(/WordPress/));
    const titleBox = host.querySelector<HTMLInputElement>("#title-wordpress")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(titleBox, "A better title");
      titleBox.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button(/^Save draft$/));
    const sent = h.save.mock.calls[0]![1].versions.find((v: { platform: string }) => v.platform === "wordpress");
    expect(sent.title).toBe("A better title");
  });

  it("with no site connected the way on is Needs your OK, and the article is not in Schedule or Publish now", async () => {
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    // only the original is sent from the toolbar: the article has no site to go to
    expect(button(/^Schedule 2$/)).toBeUndefined();
    await click(tab(/WordPress/));
    expect(document.body.textContent).toContain("not connected");
    expect(button(/Schedule only this/)).toBeUndefined();
    expect(button(/Send to Needs your OK/)).toBeTruthy();
    h.approve.mockResolvedValue({ id: "b1", platform: "wordpress", draftId: "d1", updatedAt: T1 });
    h.get.mockResolvedValue(batch([]));
    await click(button(/Send to Needs your OK/));
    expect(h.approve).toHaveBeenCalledWith("b1", "wordpress");
    expect(h.save).toHaveBeenCalled();
    expect(tab(/WordPress/)).toBeUndefined();
  });

  it("A3-12: a WordPress site that needs reconnecting reads Needs reconnecting with a Reconnect link, never not connected", async () => {
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: false, status: "needs_reauth" }]);
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    expect(button(/^Schedule 2$/)).toBeUndefined();
    await click(tab(/WordPress/));
    expect(document.body.textContent).toContain("Needs reconnecting");
    expect(document.body.textContent).not.toContain("not connected");
    const link = [...host.querySelectorAll("a")].find((a) => /Reconnect/.test(a.textContent ?? ""));
    expect(link?.getAttribute("href")).toBe("/dashboard/integrations?returnTo=%2Fdashboard%2Fcontent%2Fcreate&returnFor=wordpress");
    expect(button(/Schedule only this/)).toBeUndefined();
  });

  it("A3-12: a blog site never connected says so with a link to Connected accounts (a real page); the list not read yet never says 'not connected'", async () => {
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    await click(tab(/WordPress/));
    const link = [...host.querySelectorAll("a")].find((a) => /connect the site/.test(a.textContent ?? ""));
    expect(link?.getAttribute("href")).toBe("/dashboard/integrations");
  });

  it("★A3-12: a blog login that is connected but whose last sync failed (status error) stays publishable: only expired or needs_reauth closes the gate", async () => {
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true, status: "error" }]);
    h.get.mockResolvedValue(batch([article()]));
    await mount("b1");
    await click(tab(/WordPress/));
    expect(document.body.textContent).not.toContain("Needs reconnecting");
    expect(document.body.textContent).not.toContain("not connected");
    // an article publishes from its own settings, not the per-version schedule button
    expect(button(/^Publish$/)).toBeTruthy();
  });

  it("a connected blog site is offered in Repurpose as an article, priced, and never ticked for the merchant", async () => {
    h.integrations.mockReturnValue([{ provider: "wordpress", connected: true }]);
    await mount();
    await click(button(/^Repurpose$/));
    const box = all('[role="checkbox"]').find((c) => c.id === "rp-wordpress");
    expect(box).toBeTruthy();
    expect(box!.getAttribute("aria-checked")).toBe("false");
    expect(document.body.textContent).toContain("Article");
  });
});

describe("round 3 review", () => {
  const pubEntries = (xState: string) => [
    { channel: "facebook", itemId: "i-fb", state: "published", message: "" },
    { channel: "x", itemId: "i-x", state: xState, message: xState === "unsent" ? "It did not reach the calendar." : "" },
  ];

  it("★Write another post does not read the draft it left again, even while the address still names it", async () => {
    const dto = batch([version("x", { state: "published" })]);
    dto.create.versions[0] = { ...dto.create.versions[0]!, state: "published" } as never;
    h.get.mockImplementation(async () => dto);
    await mount("b1");
    await click(button(/Write another post/));
    expect(onBatch).toHaveBeenCalledWith(null);
    // the address (batchParam) still says b1: the cached read must not fill the page again
    expect(tab(/^X/)).toBeUndefined();
    expect(document.body.textContent).not.toContain("Everything is published");
    await act(async () => { await Promise.resolve(); });
    expect(tab(/^X/)).toBeUndefined();
  });

  it("★a version with an unsent entry is sent again through its own plan, never as a second commit", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    h.commitNow.mockResolvedValue({ planId: "pl", scheduledItemIds: ["i-fb", "i-x"] });
    h.sendAllNow.mockResolvedValue({ planId: "pl", entries: pubEntries("unsent") });
    h.sendNow.mockResolvedValue({ channel: "x", itemId: "i-x", state: "published", message: "" });
    await mount("b1");
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(h.commitNow).toHaveBeenCalledTimes(1);
    // pressing Publish now again for the same version
    await click(button(/^Publish now$/));
    await click(all("button").filter((b) => b.textContent === "Publish now").pop());
    expect(h.commitNow).toHaveBeenCalledTimes(1);
    expect(h.sendNow).toHaveBeenCalledTimes(1);
    expect(h.sendNow.mock.calls[0]![0]).toBe("pl");
  });

  it("★what was sent before a reload is shown again with its retry", async () => {
    window.sessionStorage.setItem("create-sent:b1", JSON.stringify([["x", { planId: "pl", entry: { channel: "x", itemId: "i-x", state: "unsent", message: "It did not reach the calendar." } }]]));
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(document.body.textContent).toContain("It did not reach the calendar.");
    expect(button(/Try X again/)).toBeTruthy();
  });

  it("★a viewer cannot save, repurpose, schedule, publish, write again or remove", async () => {
    srv.viewer = true;
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(document.body.textContent).toContain("Viewers can't");
    for (const re of [/^Save draft$/, /^Repurpose$/, /^Schedule/, /^Publish now$/]) expect((button(re) as HTMLButtonElement).disabled).toBe(true);
    await click(tab(/^X/));
    for (const re of [/^Remove$/, /Schedule only this/]) expect((button(re) as HTMLButtonElement).disabled).toBe(true);
  });

  it("★Schedule only this for X is off until the X price could be read, and says so", async () => {
    h.xQuote.mockRejectedValue(new Error("down"));
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/Schedule only this/));
    expect(document.body.textContent).toContain("the X price could not be read");
    const confirm = all("button").filter((b) => b.textContent === "Schedule").pop() as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(h.commitPlan).not.toHaveBeenCalled();
  });

  it("★removing a version holds the page busy while it runs", async () => {
    let done!: (v: unknown) => void;
    h.get.mockResolvedValue(batch([version("x")]));
    h.remove.mockReturnValue(new Promise((r) => { done = r; }));
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Remove$/));
    expect((button(/^Save draft$/) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { done({ id: "b1", removed: "x", updatedAt: T1 }); });
  });
});

describe("?channel= from a channel page", () => {
  it("starts the original on the channel asked for when it is connected, else on the first connected one", async () => {
    await mount(null, "x");
    expect(tab(/\(original\)/)?.textContent).toContain("X (original)");
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(null, "threads");
    expect(tab(/\(original\)/)?.textContent).toContain("Facebook (original)");
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(null, "tiktok");
    expect(tab(/\(original\)/)?.textContent).toContain("Facebook (original)");
  });
});

describe("★connection status on Create is the same answer every page gives (team report 2026-12-21)", () => {
  // One Meta login carries Facebook Pages and Instagram. Create showed both "Not added" while Connected accounts showed both connected: "Not added" was a word about
  // the POST (no version for that channel yet), read as a word about the connection.
  const META = { provider: "facebook", connected: true, status: "active", account: { extra: { pages: [{ pageId: "p1", pageName: "Table Story", instagramAccountId: "ig1", instagramUsername: "tablestory" }] } } };

  it("Instagram and Facebook connected through one Meta login are connected channels with no version yet: said as that, never 'Not added'", async () => {
    h.integrations.mockReturnValue([META]);
    await mount();
    const card = host.querySelector('aside[aria-label="Where and when"]');
    const text = card?.textContent ?? "";
    expect(text).not.toContain("Not added");
    expect(text).toContain("Connected, not in this post");
    // Instagram is the first connected channel, so the post starts on it; Facebook is connected and not in this post yet
    expect(tab(/\(original\)/)?.textContent).toContain("Instagram (original)");
    expect(card?.querySelector('button[aria-label="Add Facebook"]')).toBeTruthy();
  });

  it("a channel that cannot be posted to is listed apart, in the connection's own words, with the way to fix it", async () => {
    h.integrations.mockReturnValue([META, { provider: "threads", connected: false, status: "needs_reauth" }]);
    await mount();
    const text = host.querySelector('aside[aria-label="Where and when"]')?.textContent ?? "";
    expect(text).toContain("Cannot post here yet");
    expect(text).toContain("Needs reconnecting");
    expect(text).toContain("Not connected");
    expect([...document.querySelectorAll("a")].some((a) => /Open Connected accounts/.test(a.textContent ?? ""))).toBe(true);
  });
});

describe("★a channel that is connected but cannot post yet is a thing to fix, not 'Connect a channel' (round 2)", () => {
  it("every channel in a fixable state: Create says what to fix, in the connection's words, and links to Connected accounts", async () => {
    h.integrations.mockReturnValue({ only: [{ provider: "facebook", connected: true, status: "active", account: { extra: { pages: [{ pageId: "pa" }, { pageId: "pb", instagramAccountId: "igb" }] } } }] });
    h.metaPublish.mockReturnValue({ facebook: { canPublish: false, why: "no_page_chosen" }, instagram: { canPublish: false, why: "no_page_chosen" } });
    await mount();
    const text = host.textContent ?? "";
    expect(text).toContain("Finish setting up a channel to post");
    expect(text).toContain("Choose a Page");
    expect(text).not.toContain("Connect a channel to post");
    expect([...document.querySelectorAll("a")].some((a) => /Open Connected accounts/.test(a.textContent ?? ""))).toBe(true);
  });

  it("nothing connected at all is still 'Connect a channel to post'", async () => {
    h.integrations.mockReturnValue({ only: [] });
    await mount();
    expect(host.textContent).toContain("Connect a channel to post");
  });
});

describe("★the post check is back on Create (team report 2026-12-21)", () => {
  it("every version has its own check under its box; a rewrite replaces that version's words with an Undo, after asking with the price", async () => {
    await mount();
    const card = () => host.querySelector('section[aria-label$="post check"]');
    expect(card()?.textContent).toContain("60");
    expect(card()?.textContent).toContain("Put a number first.");
    expect(h.checkPost).toHaveBeenCalledWith({ platform: "facebook", text: TEXT });
    // asks first: the price is on the box and nothing has run
    await click(button(/^Shorten$/));
    expect(document.body.textContent).toContain("Costs 25 Peaks");
    expect(h.rewrite).not.toHaveBeenCalled();
    h.rewrite.mockResolvedValue({ text: "Fresh bread is out.", insert: false });
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')?.value).toBe("Fresh bread is out.");
    await click(button(/^Undo$/));
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')?.value).toBe(TEXT);
  });

  it("Schedule, Post and Save draft wait while a rewrite runs, and come back when it ends (words that land after a send would never have gone out)", async () => {
    await mount();
    let resolve!: (v: { text: string; insert: boolean }) => void;
    h.rewrite.mockReturnValue(new Promise((r) => { resolve = r; }));
    await click(button(/^Shorten$/));
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    for (const re of [/^Save draft$/, /^Schedule/, /^Publish now$/]) expect((button(re) as HTMLButtonElement).disabled, String(re)).toBe(true);
    await act(async () => { resolve({ text: "Fresh bread is out.", insert: false }); });
    await settle();
    for (const re of [/^Save draft$/, /^Schedule/, /^Publish now$/]) expect((button(re) as HTMLButtonElement).disabled, String(re)).toBe(false);
  });
});

describe("Write for: the original's channel", () => {
  const select = () => document.querySelector<HTMLSelectElement>("#write-for")!;
  const pick = (v: string) => act(async () => {
    select().value = v;
    select().dispatchEvent(new Event("change", { bubbles: true }));
  });

  it("★lists every connected channel, keeps the words when it changes, and a draft made after the change goes out on the new channel", async () => {
    await mount();
    expect([...select().options].map((o) => o.value).sort()).toEqual(["facebook", "x"]);
    expect(select().value).toBe("facebook");
    await pick("x");
    await settle();
    expect(select().value).toBe("x");
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="X post"], textarea[aria-label="Your post"]')!.value).toBe(TEXT);
    expect(tab(/X \(original\)/)).toBeTruthy();
    await click(button(/^Save draft$/));
    expect(h.create).toHaveBeenCalledWith(expect.objectContaining({ originalChannel: "x", originalText: TEXT }));
  });

  it("★the checks run again on the new channel (X is 280 characters)", async () => {
    await mount();
    const long = "a".repeat(400);
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!, long);
    await pick("x");
    await settle();
    expect(host.textContent).toMatch(/280/);
  });

  it("★a saved draft sends the new channel with the save, and a channel that already has a version is greyed out with the reason", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    const x = [...select().options].find((o) => o.value === "x")!;
    expect(x.disabled).toBe(true);
    expect(x.textContent).toContain("has a version");
    h.get.mockResolvedValue(batch([]));
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount("b1");
    await pick("x");
    await settle();
    await click(button(/^Save draft$/));
    expect(h.save.mock.calls.at(-1)![1]).toMatchObject({ originalChannel: "x" });
  });

  it("★a FAILED original written for another channel is a fresh draft there: no 'did not take it', and the old channel's sent marks are gone", async () => {
    h.get.mockResolvedValue({ ...batch([]), create: { ...batch([]).create, versions: [version("facebook", { original: true, text: TEXT, state: "failed", failReason: "token expired", writtenFromHash: null, whatChanged: null })] } });
    await mount("b1");
    expect(host.textContent).toContain("token expired");
    await pick("x");
    await settle();
    expect(host.textContent).not.toContain("token expired");
    expect(host.textContent).not.toContain("did not take it");
  });

  it("a sent original cannot change channel", async () => {
    h.get.mockResolvedValue({ ...batch([]), create: { ...batch([]).create, versions: [version("facebook", { original: true, text: TEXT, state: "published", writtenFromHash: null, whatChanged: null })] } });
    await mount("b1");
    expect(select().disabled).toBe(true);
  });
});

describe("the Drafts list", () => {
  const row = (over: Record<string, unknown> = {}) => ({ id: "d1", title: "Plum cake", channels: ["linkedin", "instagram"], originalChannel: "linkedin", updatedAt: new Date(Date.now() - 3_600_000).toISOString(), savedBy: { userId: "u1", name: "Meera" }, mine: true, scheduled: 0, published: 0, deletable: 2, canWrite: true, ...over });
  const page = (drafts: Array<Record<string, unknown>>, counts = { all: drafts.length, mine: drafts.filter((d) => d.mine).length }) => ({ drafts, next: null, counts });

  it("★lists the business's drafts with who saved them and the channels, and Open loads one straight away", async () => {
    h.list.mockResolvedValue(page([row(), row({ id: "d2", title: "Boxing Day", mine: false, savedBy: { userId: "u2", name: "Arjun" }, canWrite: false, channels: ["instagram"] })]));
    extra = { draftsOpen: true, seedText: "" };
    await mount();
    expect(host.textContent).toContain("2 drafts · this business");
    expect(host.textContent).toContain("Plum cake");
    expect(host.textContent).toContain("Meera (you)");
    expect(host.textContent).toContain("Arjun");
    expect(host.querySelector('[aria-label="Versions for LinkedIn, Instagram"]')).toBeTruthy();
    // a draft that is not yours cannot be deleted by you (its author, an owner or an admin can)
    expect((button(/Delete Boxing Day/) as HTMLButtonElement).disabled).toBe(true);
    await click(button(/^Open Plum cake$/));
    expect(onBatch).toHaveBeenLastCalledWith("d1");
  });

  it("★Open and New post with unsaved words ask first, under the button: Open without saving opens, Save draft and open saves then opens, nothing opens before", async () => {
    h.list.mockResolvedValue(page([row()]));
    const onDrafts = vi.fn();
    extra = { draftsOpen: true, onDrafts }; // a new post holding TEXT: nothing saved
    await mount();
    await click(button(/^Open Plum cake$/));
    expect(host.textContent).toContain("Your changes here are not saved.");
    expect(onBatch).not.toHaveBeenCalled();
    await click(button(/^Open without saving$/));
    expect(h.save).not.toHaveBeenCalled();
    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(onBatch).toHaveBeenLastCalledWith("d1");
    expect(onDrafts).not.toHaveBeenCalled(); // the address moves ONCE, in onBatch
    expect(host.textContent).not.toContain("Your changes here are not saved.");
  });

  it("★Save draft and open saves first and only then opens; a save that fails opens nothing and says so", async () => {
    h.list.mockResolvedValue(page([row()]));
    extra = { draftsOpen: true };
    await mount();
    await click(button(/^New post$/));
    expect(host.textContent).toContain("Your changes here are not saved.");
    h.create.mockRejectedValueOnce(new Error("down"));
    await click(button(/^Save draft and open$/));
    expect(host.textContent).toContain("could not be saved, so nothing was opened");
    expect(onBatch).not.toHaveBeenCalled();
    await click(button(/^Save draft and open$/));
    expect(h.create).toHaveBeenCalled();
    expect(onBatch).toHaveBeenLastCalledWith(null);
  });

  it("★Save draft and open on a NEW post moves the address once (to the opened draft): ?drafts=1 is not dropped on the way", async () => {
    h.list.mockResolvedValue(page([row()]));
    extra = { draftsOpen: true };
    await mount();
    await click(button(/^Open Plum cake$/));
    await click(button(/^Save draft and open$/));
    expect(h.create).toHaveBeenCalled();
    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(onBatch).toHaveBeenLastCalledWith("d1");
  });

  it("★opening a draft from another one does not read the old one again while the address catches up", async () => {
    h.get.mockResolvedValue(batch());
    h.list.mockResolvedValue(page([row({ id: "d2" })]));
    extra = { draftsOpen: true, seedText: "" };
    await mount("b1");
    h.get.mockClear();
    await click(button(/^Open Plum cake$/));
    expect(onBatch).toHaveBeenLastCalledWith("d2");
    expect(h.get).not.toHaveBeenCalledWith("b1");
  });

  it("★the list opens whatever is wrong with the page behind it: no connected channel, a draft that could not be read", async () => {
    h.list.mockResolvedValue(page([row()]));
    extra = { draftsOpen: true, seedText: "" };
    h.integrations.mockReturnValue({ only: [] });
    await mount();
    expect(host.querySelector('section[aria-label="Drafts"]')).toBeTruthy();
    expect(host.textContent).not.toContain("Connect a channel to post");
    await act(async () => root.unmount());
    root = createRoot(host);
    h.integrations.mockReturnValue([]);
    h.get.mockRejectedValue(new Error("That draft could not be opened"));
    await mount("b1");
    expect(host.querySelector('section[aria-label="Drafts"]')).toBeTruthy();
  });

  it("★a viewer can open the list (its rows say what they may do); only a running write turns the button off", async () => {
    srv.viewer = true;
    await mount();
    expect((button(/^Drafts/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("★closing the Delete box before the request answers still leaves the open draft", async () => {
    h.get.mockResolvedValue(batch());
    h.list.mockResolvedValue(page([row({ id: "b1" })]));
    let done!: (v: unknown) => void;
    h.discard.mockReturnValue(new Promise((r) => { done = r; }));
    extra = { draftsOpen: true, seedText: "" };
    await mount("b1");
    await click(button(/^Delete Plum cake$/));
    await click(all("button").find((b) => b.textContent === "Delete draft"));
    await click(all("button").find((b) => b.textContent === "Cancel" && !!b.closest('[role="dialog"]')));
    expect(onBatch).not.toHaveBeenCalled();
    await act(async () => { done({ id: "b1", discarded: true }); });
    await settle();
    expect(onBatch).toHaveBeenLastCalledWith(null, { keepDrafts: true });
  });

  it("with nothing unsaved, Open goes straight there (no question)", async () => {
    h.list.mockResolvedValue(page([row()]));
    extra = { draftsOpen: true, seedText: "" };
    await mount();
    await click(button(/^Open Plum cake$/));
    expect(host.textContent).not.toContain("Your changes here are not saved.");
    expect(onBatch).toHaveBeenLastCalledWith("d1");
  });

  it("★while a save is running the Drafts button is off, so the page cannot be left under it", async () => {
    h.get.mockResolvedValue(batch());
    await mount("b1");
    h.save.mockReturnValue(new Promise(() => {}));
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!, `${TEXT} More.`);
    await click(button(/^Save draft$/));
    expect((button(/^Drafts/) as HTMLButtonElement).disabled).toBe(true);
  });

  it("★deleting the draft that is open leaves it: the batch goes off the address (the list stays) and its cached read is dropped", async () => {
    h.get.mockResolvedValue(batch());
    h.list.mockResolvedValue(page([row({ id: "b1" })]));
    h.discard.mockResolvedValue({ id: "b1", discarded: true });
    extra = { draftsOpen: true, seedText: "" };
    await mount("b1");
    expect(qcCurrent.getQueryCache().findAll({ queryKey: ["content-create-batch"] }).filter((q) => q.state.data !== undefined).length).toBeGreaterThan(0);
    await click(button(/^Delete Plum cake$/));
    await click(all("button").find((b) => b.textContent === "Delete draft"));
    expect(h.discard).toHaveBeenCalledWith("b1");
    expect(onBatch).toHaveBeenLastCalledWith(null, { keepDrafts: true });
    expect(qcCurrent.getQueryCache().findAll({ queryKey: ["content-create-batch"] }).filter((q) => q.state.data !== undefined)).toHaveLength(0);
  });

  it("deleting another draft does not touch the one on screen", async () => {
    h.get.mockResolvedValue(batch());
    h.list.mockResolvedValue(page([row({ id: "other" })]));
    h.discard.mockResolvedValue({ id: "other", discarded: true });
    extra = { draftsOpen: true, seedText: "" };
    await mount("b1");
    await click(button(/^Delete Plum cake$/));
    await click(all("button").find((b) => b.textContent === "Delete draft"));
    expect(onBatch).not.toHaveBeenCalled();
  });

  it("★a draft with every version posted has no Delete button, and says why", async () => {
    h.list.mockResolvedValue(page([row({ deletable: 0, scheduled: 0 })]));
    extra = { draftsOpen: true, seedText: "" };
    await mount();
    expect(button(/^Delete Plum cake/)).toBeUndefined();
    expect(host.textContent).toContain("Every version is already posted; nothing to delete.");
  });

  it("★every save of a draft makes the Drafts list and its count read again", async () => {
    h.get.mockResolvedValue(batch());
    await mount("b1");
    const before = h.list.mock.calls.length;
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!, `${TEXT} More.`);
    await click(button(/^Save draft$/));
    await settle();
    expect(h.list.mock.calls.length).toBeGreaterThan(before);
  });

  it("★the Continue line leaves out 'saved' when the time is unknown, and shows an ellipsis only when the words were cut", async () => {
    h.latest.mockResolvedValue({ draft: { id: "dS", updatedAt: null, versions: 1, title: "Short title" } });
    extra = { seedText: "" };
    await mount();
    const line = host.querySelector('p[role="status"]')?.textContent ?? "";
    expect(line).toContain("Continue “Short title”");
    expect(line).not.toContain("saved");
    expect(line).not.toContain("…");
  });

  it("a row with no saved time says no time (never 'Saved Invalid date')", async () => {
    h.list.mockResolvedValue(page([row({ updatedAt: null })]));
    extra = { draftsOpen: true, seedText: "" };
    await mount();
    expect(host.textContent).toContain("Meera (you)");
    expect(host.textContent).not.toContain("Saved");
  });

  it("Mine asks the api for the viewer's own and says the counts", async () => {
    h.list.mockResolvedValue(page([row()], { all: 3, mine: 1 }));
    extra = { draftsOpen: true };
    await mount();
    expect(button(/^Mine/)?.textContent).toContain("1");
    expect(button(/^Everyone/)?.textContent).toContain("3");
    await click(button(/^Mine/));
    expect(h.list).toHaveBeenLastCalledWith({ mine: true, cursor: null });
  });

  it("★Delete asks under its button, says how many versions go, and discards only after the press", async () => {
    h.list.mockResolvedValue(page([row()]));
    h.discard.mockResolvedValue({ id: "d1", discarded: true });
    extra = { draftsOpen: true };
    await mount();
    expect(h.discard).not.toHaveBeenCalled();
    await click(button(/^Delete Plum cake$/));
    expect(document.body.textContent).toContain("Delete this draft?");
    expect(document.body.textContent).toContain("Its 2 versions go too. Scheduled and posted versions are not touched.");
    await click(all("button").find((b) => b.textContent === "Delete draft"));
    expect(h.discard).toHaveBeenCalledWith("d1");
  });

  it("★a draft with a scheduled version stays: the box says so and offers no Delete button", async () => {
    h.list.mockResolvedValue(page([row({ scheduled: 1, deletable: 1 })]));
    extra = { draftsOpen: true };
    await mount();
    await click(button(/^Delete Plum cake$/));
    expect(document.body.textContent).toContain("This draft stays");
    expect(all("button").some((b) => b.textContent === "Delete draft")).toBe(false);
  });

  it("says plainly when there are no drafts, and that a failed read is an error, not an empty list", async () => {
    extra = { draftsOpen: true };
    await mount();
    expect(host.textContent).toContain("No drafts");
    document.body.innerHTML = "";
    h.list.mockRejectedValue(new Error("The drafts could not be read."));
    host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount();
    expect(host.querySelector('[role="alert"]')?.textContent ?? "").toContain("could not be read");
    expect(host.textContent).not.toContain("No drafts");
  });

  it("the Drafts button shows the business's count and opens the list", async () => {
    h.list.mockResolvedValue(page([row()], { all: 4, mine: 1 }));
    const onDrafts = vi.fn();
    extra = { onDrafts };
    await mount();
    expect(button(/^Drafts/)?.textContent).toContain("4");
    await click(button(/^Drafts/));
    expect(onDrafts).toHaveBeenCalledWith(true);
  });
});

describe("Preview shows the post as its channel will show it; Edit is the boxes", () => {
  const LONG = `${"Our Christmas hampers are packed by hand and sent the same week you order them, so there is time to spare. ".repeat(4)}Last orders on 20 Dec. #Gifts`;
  const pic = "https://m.test/hamper.jpg";
  const preview = () => document.querySelector<HTMLElement>('[data-slot="channel-preview"]');
  async function openPreview(platform: string, over: Record<string, unknown> = {}) {
    h.get.mockResolvedValue(batch([version(platform, { text: LONG, mediaUrls: [pic], hashtags: ["Christmas"], firstComment: "Link in bio", ...over })]));
    await mount("b1");
    await click(tab(new RegExp(`^${platform === "x" ? "X" : platform}`, "i")));
  }

  it("the old Preview was a plain card: Edit has no channel look, Preview has the account, the planned time, the real photo and \"see more\"", async () => {
    await openPreview("linkedin");
    expect(preview()).toBeNull(); // Edit: the box, no channel look
    expect(host.querySelector('textarea[aria-label="LinkedIn post"]')).toBeTruthy();
    await click(button(/^Preview$/));
    const el = preview()!;
    expect(el.getAttribute("aria-label")).toBe("LinkedIn preview");
    expect(host.querySelector('textarea[aria-label="LinkedIn post"]')).toBeNull(); // nothing to type in
    expect(el.textContent).toContain("Table Story"); // who it goes out from
    expect(el.textContent).toMatch(/\d{1,2}:\d{2}/); // the planned time, on the team clock
    expect(el.querySelector("img")?.getAttribute("src")).toBe(pic); // the real photo, a thumbnail not a count
    expect(el.textContent).not.toContain("photo attached");
    expect(el.textContent).toContain("see more");
    expect(el.textContent).not.toContain("Last orders on 20 Dec");
    await click([...el.querySelectorAll("button")].find((b) => b.textContent === "see more"));
    expect(preview()!.textContent).toContain("Last orders on 20 Dec");
    await click(button(/^Edit$/));
    expect(preview()).toBeNull();
    expect(host.querySelector('textarea[aria-label="LinkedIn post"]')).toBeTruthy();
  });

  it("LinkedIn goes out as the chosen Page, not the business", async () => {
    h.identity.mockReturnValue({ data: { status: "active", scopes: ["w_organization_social"], person: { urn: "urn:li:person:1", name: "Asha" }, pages: [{ id: "77", name: "Table Story Kitchens", role: "ADMIN" }], activePageId: "77" }, isError: false, refetch: vi.fn() });
    await openPreview("linkedin", { text: "Short post." });
    await click(button(/^Preview$/));
    expect(preview()!.textContent).toContain("Table Story Kitchens");
  });

  it("Instagram: the caption is cut with \"see more\", the first comment is not shown as a LinkedIn would, the photo is the square picture", async () => {
    h.integrations.mockReturnValue([{ provider: "instagram", connected: true }]);
    await openPreview("instagram");
    await click(button(/^Preview$/));
    const el = preview()!;
    expect(el.getAttribute("aria-label")).toBe("Instagram preview");
    expect(el.querySelector("img")!.parentElement!.className).toContain("aspect-square");
    expect(el.textContent).toContain("see more");
    expect(el.textContent).toContain("Table Story");
    expect(host.querySelector('textarea[aria-label="Instagram post"]')).toBeNull();
  });

  it("Facebook (the original's tab): short words are shown whole with the public line and no \"see more\"", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    typeInto(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!, "Hampers are in.");
    await click(button(/^Preview$/));
    const el = preview()!;
    expect(el.getAttribute("aria-label")).toBe("Facebook preview");
    expect(el.textContent).toContain("Hampers are in.");
    expect(el.textContent).toContain("Public");
    expect(el.textContent).not.toContain("see more");
  });

  it("X: a thread shows as its own numbered parts, and the part boxes are Edit's", async () => {
    await openPreview("x", { text: "Part one of the thread.", thread: ["Part two.", "Part three."], mediaUrls: [] });
    expect(host.querySelector('fieldset[aria-label="X thread"]')).toBeTruthy();
    await click(button(/^Preview$/));
    const el = preview()!;
    expect(el.getAttribute("aria-label")).toBe("X preview");
    expect(el.textContent).toContain("1/3");
    expect(el.textContent).toContain("Part three.");
    expect(host.querySelector('fieldset[aria-label="X thread"]')).toBeNull();
  });

  it("the original's tab previews as its own channel, with the words as typed", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    const box = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!;
    typeInto(box, "Typed just now for Facebook.");
    await click(button(/^Preview$/));
    expect(preview()!.getAttribute("aria-label")).toBe("Facebook preview");
    expect(preview()!.textContent).toContain("Typed just now for Facebook.");
  });
});

describe("★every Create read is keyed by the business", () => {
  it("after a business switch the page offers THAT business's last draft, not the cached one of the other", async () => {
    h.latest.mockResolvedValueOnce({ draft: { id: "dA", updatedAt: null, versions: 2, title: "Draft of A" } }).mockResolvedValue({ draft: { id: "dB", updatedAt: null, versions: 1, title: "Draft of B" } });
    qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const page = <QueryClientProvider client={qcCurrent}><CreateWorkspace seedText="" batchParam={null} onBatch={onBatch} channel={null} /></QueryClientProvider>;
    await act(async () => root.render(page));
    await settle();
    expect(all("button").some((b) => /Draft of A/.test(b.textContent ?? ""))).toBe(true);
    await act(async () => clock.set({ ready: false, businessKey: "biz2" }));
    await act(async () => clock.set({ ready: true }));
    await settle();
    await click(all("button").find((b) => /Draft of B/.test(b.textContent ?? "")));
    expect(onBatch).toHaveBeenLastCalledWith("dB");
  });
});

describe("★a draft on screen survives the business dropping out for a moment", () => {
  it("no loading state and no error: the words stay", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(host.querySelector('textarea[aria-label="Your post"]')).toBeTruthy();
    h.get.mockClear();
    await act(async () => clock.set({ state: "no-business", businessKey: null }));
    await act(async () => clock.set({ state: "ready", ready: true, businessKey: "biz1" }));
    await settle();
    expect(host.querySelector('textarea[aria-label="Your post"]')).toBeTruthy();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).not.toContain("Loading Create");
  });
  it("a real switch to another business leaves the draft and starts empty, with no Retry that can only fail", async () => {
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    h.get.mockClear();
    h.get.mockRejectedValue(new Error("not yours"));
    await act(async () => clock.set({ ready: false, businessKey: "biz2" }));
    await act(async () => clock.set({ ready: true }));
    await settle();
    expect(onBatch).toHaveBeenLastCalledWith(null);
    expect(h.get).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(button(/^Try again$/)).toBeUndefined();
  });
});

describe("★what the preview shows is what goes out: tags, thread parts, no invented link card", () => {
  const preview = () => document.querySelector<HTMLElement>('[data-slot="channel-preview"]');
  const okPlan = () => h.commitPlan.mockImplementation(async (body: { channels: Array<{ channel: string }> }) => ({ planId: "p", scheduledItemIds: [`item-${body.channels[0]!.channel}`], requestId: "r", resolvedTimes: [] }));
  it("the commit carries the version's tags in its words, once, and the preview shows the same words", async () => {
    okPlan();
    h.get.mockResolvedValue(batch([version("x", { text: "Hampers are in #Gifts", hashtags: ["gifts", "Christmas"] })]));
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Preview$/));
    expect(preview()!.textContent).toContain("Hampers are in #Gifts");
    expect(preview()!.textContent).toContain("#Christmas");
    expect(preview()!.textContent!.match(/#Gifts/gi)).toHaveLength(1);
    await viaConfirm(/Schedule only this/, "Schedule");
    const sent = h.commitPlan.mock.calls.map((c) => c[0].channels[0]).find((c: { channel: string }) => c.channel === "x");
    expect(sent.payload.text).toBe("Hampers are in #Gifts\n\n#Christmas");
  });
  it("the original's tab sends its tags too", async () => {
    okPlan();
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    await click(button(/^Schedule 2$/));
    await click(all("button").filter((b) => b.textContent === "Schedule 2").pop());
    const fb = h.commitPlan.mock.calls.map((c) => c[0].channels[0]).find((c: { channel: string }) => c.channel === "facebook");
    expect(fb).toBeTruthy(); // the original has no tags of its own: its words go out as typed
    expect(JSON.stringify(fb.payload)).not.toContain("undefined");
  });
  it("an X thread goes out as the parts written, tags on the last, and the preview never re-cuts a long single post", async () => {
    okPlan();
    h.get.mockResolvedValue(batch([version("x", { text: "First.", thread: ["Second.", "Third."], hashtags: ["Gifts"] })]));
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Preview$/));
    expect(preview()!.textContent).toContain("1/3");
    expect(preview()!.textContent).toContain("Third.");
    expect(preview()!.textContent).toContain("#Gifts");
    await viaConfirm(/Schedule only this/, "Schedule");
    const x = h.commitPlan.mock.calls.map((c) => c[0].channels[0]).find((c: { channel: string }) => c.channel === "x");
    expect(x.payload.threadParts).toEqual(["First.", "Second.", "Third.\n\n#Gifts"]);
  });
  it("a single X post over the limit is ONE post plus the problem line, never numbered parts", async () => {
    h.get.mockResolvedValue(batch([version("x", { text: Array.from({ length: 80 }, (_, i) => `word${i}`).join(" "), thread: null })]));
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Preview$/));
    expect(preview()!.textContent).not.toContain("1/2");
    expect(document.body.textContent).toContain("X (Twitter) allows");
  });
  it("no link card from an address in the words (the payload carries none), and the counter stays in Preview", async () => {
    h.get.mockResolvedValue(batch([version("x", { text: "Read https://tablestory.in/joseph." })]));
    await mount("b1");
    await click(tab(/^X/));
    await click(button(/^Preview$/));
    expect(preview()!.querySelector(".rounded-lg.border")).toBeNull();
    expect(document.body.textContent).toMatch(/\d+ \/ 280/);
  });
});

describe("★a business switch while a press is running", () => {
  it("a charged write that finishes after the switch shows nothing on the other business's page, and no draft is read under it", async () => {
    let finish!: (v: unknown) => void;
    h.repurpose.mockImplementation(() => new Promise((r) => { finish = r; }));
    h.get.mockResolvedValue(batch([]));
    await mount("b1");
    await click(button(/^Repurpose$/));
    await click(all('[role="checkbox"]').find((c) => c.id === "rp-x"));
    await click(button(/Write 1 version/));
    expect(h.repurpose).toHaveBeenCalledTimes(1);
    // the merchant switches business while the write runs
    await act(async () => clock.set({ ready: false, businessKey: "biz2" }));
    await act(async () => clock.set({ ready: true }));
    await settle();
    h.get.mockClear();
    h.toastSuccess.mockClear();
    await act(async () => finish({ socialPostId: "b1", adaptations: [{ platform: "x" }], blogDrafts: [], failedPlatforms: [] }));
    await settle();
    expect(h.get).not.toHaveBeenCalled();
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(tab(/^X/)).toBeUndefined();
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')?.value ?? "").toBe("");
  });
});

describe("★a link to another draft is read, not ignored", () => {
  it("?batch=A then ?batch=B shows B, and a B that cannot be read is an error", async () => {
    const base = batch([version("x")]);
    const other = { ...base, id: "b2", create: { ...base.create, originalText: "The second draft.", versions: base.create.versions.map((v: Record<string, unknown>) => (v.original ? { ...v, text: "The second draft." } : v)) } };
    h.get.mockImplementation(async (id: string) => (id === "b2" ? other : batch([version("x")])));
    qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const page = (id: string) => <QueryClientProvider client={qcCurrent}><CreateWorkspace seedText="" batchParam={id} onBatch={onBatch} channel={null} /></QueryClientProvider>;
    await act(async () => root.render(page("b1")));
    await settle();
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!.value).toBe(TEXT);
    await act(async () => root.render(page("b2")));
    await settle();
    expect(host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Your post"]')!.value).toBe("The second draft.");
    h.get.mockRejectedValue(new Error("That draft could not be opened"));
    await act(async () => root.render(page("b3")));
    await settle();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("could not be opened");
  });
});

describe("★a business with no zone is asked to choose one, never scheduled on UTC (TZONE review)", () => {
  it("shows the choose-your-zone note and reads and makes nothing", async () => {
    clock.set({ zone: "UTC", ready: true, unset: true });
    h.get.mockResolvedValue(batch([version("x")]));
    await mount("b1");
    expect(document.body.textContent).toContain("Choose your business time zone");
    expect(h.get).not.toHaveBeenCalled();
    expect(button(/^Schedule/)).toBeFalsy();
  });
});

describe("★a second tab's words with `address: false` (Save draft and open)", () => {
  const box: { s: Session | null } = { s: null };
  function Probe() {
    const s = useCreateSession({ seedText: TEXT, batchParam: null, onBatch, channel: null, ideaId: "a1b2c3d4e5f60718293a4b5c" });
    useEffect(() => { box.s = s; });
    return null;
  }
  it("the separate draft is made and saved, the session does NOT move the address, and the save counts as done (no 'could not be saved')", async () => {
    h.create.mockResolvedValueOnce({ id: "older", updatedAt: T0, existing: true }).mockResolvedValueOnce({ id: "mine", updatedAt: T0 });
    h.get.mockResolvedValue(batch());
    const q = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await act(async () => root.render(<QueryClientProvider client={q}><Probe /></QueryClientProvider>));
    await settle();
    let ok: boolean | undefined;
    await act(async () => { ok = await box.s!.saveDraft({ address: false }); });
    expect(ok).toBe(true);
    expect(onBatch).not.toHaveBeenCalled();
    expect(h.create).toHaveBeenCalledTimes(2);
  });
});

describe("★the best time offered is on the page's own clock and arrives without holding the page (TZONE review)", () => {
  const box: { s: Session | null } = { s: null };
  function Probe({ batchParam, channel }: { batchParam: string | null; channel: string | null }) {
    const s = useCreateSession({ seedText: batchParam ? "" : TEXT, batchParam, onBatch, channel });
    useEffect(() => {
      box.s = s;
    });
    return null;
  }
  const open = async (batchParam: string | null, channel: string | null) => {
    qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await act(async () => root.render(<QueryClientProvider client={qcCurrent}><Probe batchParam={batchParam} channel={channel} /></QueryClientProvider>));
    await settle();
  };
  const own = (channel: string, dayOfWeek: number, hour: number, timezone: string) => ({ channel, source: "own", best: { dayOfWeek, hour }, timezone, label: "x", scoredPosts: 9, bestPosts: 4 });
  const timeOf = (p: string) => box.s!.all.find((v) => v.platform === p)?.time as string;
  const dow = (t: string) => new Date(`${t}:00Z`).getUTCDay();

  it("a slot worked out on ANOTHER clock is moved onto the page's: Monday 01:00 India time is Sunday 23:30 in Dubai", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    bestMock.v = { views: { x: own("x", 1, 1, "Asia/Kolkata") }, settled: true };
    await open(null, "x");
    expect(timeOf("x")).toMatch(/T23:30$/);
    expect(dow(timeOf("x"))).toBe(0);
  });

  it("the original is made AT ONCE on the plain default, then moves onto the best time when it answers; a time the person set is left alone", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    bestMock.v = { views: {}, settled: false };
    await open(null, "x");
    expect(timeOf("x")).toMatch(/T09:00$/); // not held on the best times
    bestMock.v = { views: { x: own("x", 3, 15, "Asia/Dubai") }, settled: true };
    await act(async () => clock.set({}));
    await settle();
    expect(timeOf("x")).toMatch(/T15:00$/);
    expect(dow(timeOf("x"))).toBe(3);
  });

  it("a time the person already set is not moved when the best times answer", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    bestMock.v = { views: {}, settled: false };
    await open(null, "x");
    await act(async () => box.s!.setTime("x", "2026-12-30T08:15"));
    bestMock.v = { views: { x: own("x", 3, 15, "Asia/Dubai") }, settled: true };
    await act(async () => clock.set({}));
    await settle();
    expect(timeOf("x")).toBe("2026-12-30T08:15");
  });

  it("a draft read before the best times answered takes them when they do (unscheduled versions only)", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    h.get.mockResolvedValue(batch([version("x"), version("instagram", { state: "scheduled", scheduledItemId: "item-i", scheduledAt: "2026-12-25T04:00:00.000Z" })]));
    bestMock.v = { views: {}, settled: false };
    await open("b1", null);
    expect(timeOf("x")).toMatch(/T(09|10):(00|30)$/);
    bestMock.v = { views: { x: own("x", 3, 15, "Asia/Dubai"), instagram: own("instagram", 3, 15, "Asia/Dubai") }, settled: true };
    await act(async () => clock.set({}));
    await settle();
    expect(timeOf("x")).toMatch(/T15:00$/);
    expect(timeOf("instagram")).toBe("2026-12-25T08:00"); // a scheduled one keeps the instant it was committed at (04:00Z, Dubai)
  });

  it("★a time the person set that happens to EQUAL the plain default is still theirs: the best times never move it", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    bestMock.v = { views: {}, settled: false };
    await open(null, "x");
    const plain = timeOf("x");
    await act(async () => box.s!.setTime("x", plain)); // the same wall string, now chosen
    bestMock.v = { views: { x: own("x", 3, 15, "Asia/Dubai") }, settled: true };
    await act(async () => clock.set({}));
    await settle();
    expect(timeOf("x")).toBe(plain);
  });

  it("★a kept (touched) time is not handed out again as a best time to another version", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    h.get.mockResolvedValue(batch([version("x"), version("instagram")]));
    bestMock.v = { views: {}, settled: false };
    await open("b1", null);
    // the person puts instagram on Wednesday 15:00 Dubai time, which is also the best slot of x and of the original
    const wed = (() => { for (let i = 1; i < 9; i++) { const d = new Date(Date.now() + i * 86400000); if (new Date(d.toISOString().slice(0, 10) + "T00:00:00Z").getUTCDay() === 3) return d.toISOString().slice(0, 10) + "T15:00"; } return ""; })();
    await act(async () => box.s!.setTime("instagram", wed));
    bestMock.v = { views: { x: own("x", 3, 15, "Asia/Dubai"), facebook: own("facebook", 3, 15, "Asia/Dubai") }, settled: true };
    await act(async () => clock.set({}));
    await settle();
    expect(timeOf("instagram")).toBe(wed);
    expect(timeOf("x")).not.toBe(wed);
    expect(timeOf("facebook")).not.toBe(wed);
  });

  it("two versions with the same best slot never get the same time", async () => {
    clock.set({ zone: "Asia/Dubai", ready: true });
    h.get.mockResolvedValue(batch([version("x"), version("instagram")]));
    bestMock.v = { views: {}, settled: false };
    await open("b1", null);
    bestMock.v = { views: { x: own("x", 3, 15, "Asia/Dubai"), instagram: own("instagram", 3, 15, "Asia/Dubai"), facebook: own("facebook", 3, 15, "Asia/Dubai") }, settled: true };
    await act(async () => clock.set({}));
    await settle();
    const times = box.s!.all.map((v) => v.time);
    expect(new Set(times).size).toBe(times.length);
  });
});

describe("★REPLOAD: a held draft that is not read yet holds every action (2026-12-23 tester report, Table Story dev: Repurpose refused with 'has not finished loading')", () => {
  const box: { s: Session | null } = { s: null };
  function Probe({ batchParam }: { batchParam: string | null }) {
    const s = useCreateSession({ seedText: "", batchParam, onBatch, channel: null });
    useEffect(() => {
      box.s = s;
    });
    return null;
  }
  const show = async (batchParam: string | null) => {
    await act(async () => root.render(<QueryClientProvider client={qcCurrent}><Probe batchParam={batchParam} /></QueryClientProvider>));
    await settle();
  };
  const open = async (batchParam: string | null) => {
    qcCurrent = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await show(batchParam);
  };
  const draft = (id: string) => ({ ...batch([]), id });
  const tokens = { posts: "tok-posts" };
  const written = { socialPostId: "d9", adaptations: [{ platform: "x" }], blogDrafts: [], failedPlatforms: [] };
  const loadingToast = () => h.toastError.mock.calls.some(([m]) => /loading/.test(String(m)));
  /** Write for X and say where it went: the save is made against the loaded time, into THAT draft. */
  async function writeInto(id: string) {
    h.repurpose.mockResolvedValue({ ...written, socialPostId: id });
    let out: string[] = [];
    await act(async () => { out = await box.s!.write(["x"], tokens, "add"); });
    expect(out).toEqual(["x"]);
    expect(h.save).toHaveBeenCalledWith(id, expect.objectContaining({ updatedAt: T0 }));
    expect(h.repurpose.mock.calls[0]![0].create.batchId).toBe(id);
    expect(loadingToast()).toBe(false);
  }

  it("Continue a draft, then Write before its read arrives: the page waits, and once it is read the versions go into THAT draft against its loaded time", async () => {
    await open(null);
    await act(async () => box.s!.setText(TEXT));
    await settle();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    h.get.mockImplementation(async (id: string) => { await gate; return draft(id); });
    await act(async () => box.s!.adoptDraft("d9"));
    await settle();
    // the address has not caught up: the draft is held, not read
    expect(box.s!.loading).toBe(true);
    await act(async () => { expect(await box.s!.write(["x"], tokens, "add")).toEqual([]); });
    expect(h.repurpose).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
    expect(loadingToast()).toBe(false);
    expect(h.toastInfo).toHaveBeenCalledWith(expect.stringContaining("still loading"));
    await show("d9");
    await act(async () => release());
    await settle();
    expect(box.s!.loading).toBe(false);
    await writeInto("d9");
  });

  it("opening a draft from the Drafts list, then Write before its read arrives: the same", async () => {
    h.get.mockResolvedValueOnce(draft("b1"));
    await open("b1");
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    h.get.mockImplementation(async (id: string) => { await gate; return draft(id); });
    await act(async () => box.s!.openDraft("d2"));
    await settle();
    expect(box.s!.loading).toBe(true);
    await act(async () => { expect(await box.s!.write(["x"], tokens, "add")).toEqual([]); });
    expect(h.repurpose).not.toHaveBeenCalled();
    expect(loadingToast()).toBe(false);
    await show("d2");
    await act(async () => release());
    await settle();
    expect(box.s!.loading).toBe(false);
    await writeInto("d2");
  });

  it("Schedule, Publish and Save also wait for a held draft, and say so", async () => {
    await open(null);
    h.get.mockImplementation(() => new Promise(() => {}));
    await act(async () => box.s!.adoptDraft("d9"));
    await settle();
    await act(async () => { await box.s!.schedule(); await box.s!.publish(); await box.s!.saveDraft(); });
    expect(h.commitPlan).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
    expect(loadingToast()).toBe(false);
  });

  it("a read that FAILS shows the load error with Retry (never an empty draft), actions stay held, and Retry then lets Write through", async () => {
    await open(null);
    h.get.mockRejectedValue(new ApiError("INTERNAL", "down", 500));
    await act(async () => box.s!.adoptDraft("d9"));
    await show("d9");
    expect(box.s!.loadError?.message).toBeTruthy();
    expect(box.s!.loading).toBe(false);
    await act(async () => { expect(await box.s!.write(["x"], tokens, "add")).toEqual([]); });
    expect(h.repurpose).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
    h.get.mockResolvedValue(draft("d9"));
    await act(async () => box.s!.loadError!.retry());
    await settle();
    expect(box.s!.loadError).toBeNull();
    await writeInto("d9");
  });

  it("Write another post while a draft is held lets go of it: nothing waits for a read that will never be taken in", async () => {
    await open(null);
    h.get.mockImplementation(() => new Promise(() => {}));
    await act(async () => box.s!.adoptDraft("d9"));
    await settle();
    await act(async () => box.s!.startNew());
    await settle();
    expect(box.s!.loading).toBe(false);
  });
  // ★2026-12-23 REPLOAD gap: a draft with no saved time spun forever ("Loading Create"); legacy rows repaired by mongodb mig 8230
  const noTime = (id: string) => ({ ...draft(id), create: { ...draft(id).create!, updatedAt: null } });

  it("opening a draft whose read has no saved time shows the load error with Retry (never 'Loading Create'), and Retry with a good read shows the draft and Write goes through against that time", async () => {
    h.get.mockResolvedValue(noTime("d9"));
    await open("d9");
    expect(box.s!.loadError?.message).toBe("This draft could not be opened. Try again.");
    expect(box.s!.loading).toBe(false);
    h.get.mockResolvedValue(draft("d9"));
    await act(async () => box.s!.loadError!.retry());
    await settle();
    expect(box.s!.loadError).toBeNull();
    expect(box.s!.loading).toBe(false);
    await writeInto("d9");
  });

  it("pressing Write while that error shows makes no toast and no request (a draft taken by Continue, held with no time)", async () => {
    await open(null);
    await act(async () => box.s!.setText(TEXT));
    await settle();
    h.get.mockResolvedValue(noTime("d9"));
    await act(async () => box.s!.adoptDraft("d9"));
    await show("d9");
    expect(box.s!.loadError).not.toBeNull();
    h.toastInfo.mockClear();
    h.toastError.mockClear();
    await act(async () => { expect(await box.s!.write(["x"], tokens, "add")).toEqual([]); });
    expect(h.toastInfo).not.toHaveBeenCalled();
    expect(h.toastError).not.toHaveBeenCalled();
    expect(h.repurpose).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
});

/**
 * Pin: an article that is not WordPress's (a Shopify blog's) behaves as it did before WordPress had publish settings. These pass on the master before that change too.
 */
describe("★an article that is not WordPress's is as it was", () => {
  const HTML = "<h2>Steep</h2><p>Warm the pot.</p>";
  const shopify = (over: Record<string, unknown> = {}) => version("shopify", { text: "Steep\n\nWarm the pot.", blog: { title: "Tea", html: HTML }, ...over });
  const open = async (v = shopify()) => {
    h.integrations.mockReturnValue([{ provider: "shopify", connected: true }]);
    h.get.mockResolvedValue(batch([v]));
    h.commitPlan.mockImplementation(async () => ({ planId: "p", scheduledItemIds: ["item-s"], requestId: "r", resolvedTimes: [] }));
    await mount("b1");
    await click(tab(/Shopify/));
  };
  const set = (sel: string, value: string) => {
    const el = host.querySelector<HTMLInputElement>(sel)!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const saved = () => h.save.mock.calls.at(-1)![1].versions.find((v: { platform: string }) => v.platform === "shopify");

  it("saves its words, pictures and title, never settings or a date", async () => {
    await open();
    set("#time-shopify", `${NEXT_WEEK}T09:30`);
    await click(button(/^Save draft$/));
    expect(saved()).toStrictEqual({ platform: "shopify", text: "Steep\n\nWarm the pot.", mediaUrls: [], title: "Tea" });
  });

  it("a changed time is not the merchant's words, and the article keeps its markup when scheduled", async () => {
    await open();
    set("#time-shopify", `${NEXT_WEEK}T09:30`);
    await settle();
    expect(document.body.textContent).not.toContain("You edited this version");
    await viaConfirm(/Schedule only this/, "Schedule");
    expect(h.commitPlan.mock.calls[0]![0].channels).toStrictEqual([{ channel: "shopify", payload: { text: HTML, channelOptions: { title: "Tea", contentHtml: HTML } } }]);
  });

  it("an edited title counts as edited and goes out with the new title", async () => {
    await open();
    set("#title-shopify", "Better tea");
    await settle();
    expect(document.body.textContent).toContain("You edited this version");
    await viaConfirm(/Schedule only this/, "Schedule");
    const [entry] = h.commitPlan.mock.calls[0]![0].channels;
    expect(entry.payload.channelOptions.title).toBe("Better tea");
    expect(entry.payload.text).toBe(HTML);
  });

  it("with a problem it holds the whole press, and nothing is said to be left out", async () => {
    await open(shopify({ blog: { title: "", html: HTML } }));
    await click(button(/^Publish now$/));
    expect((all("button").filter((b) => b.textContent === "Publish now").pop() as HTMLButtonElement).disabled).toBe(true);
    expect(document.body.textContent).not.toContain("left out");
    expect(h.wpOptions).not.toHaveBeenCalled();
  });
});
