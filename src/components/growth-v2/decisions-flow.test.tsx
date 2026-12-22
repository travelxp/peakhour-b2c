// @vitest-environment jsdom
/**
 * The Decisions screen against mocked routes (lane H2): what a person clicks, what is sent, what they are told.
 *
 * The api client is the only double. The hooks, the screen and the card are the real ones, rendered in jsdom, so
 * "Approve sends POST .../approve" and "NEEDS_REAUTH renders a Reconnect link" are read off the page, not assumed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DecisionAskResponse, DecisionQueue, DecisionsResponse, DecisionView, GuardrailBlockView, WaitingReviewView } from "@/lib/api/growth-v2";
import { NOT_BUILT } from "@/lib/api/growth-v2";

const h = vi.hoisted(() => ({
  get: vi.fn<(path: string) => Promise<unknown>>(),
  post: vi.fn<(path: string, body?: unknown) => Promise<unknown>>(),
  toast: vi.fn<(msg: string) => void>(),
  search: "",
  decisionById: {} as Record<string, unknown>,
}));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1", name: "Acme Tea" } }) }));
vi.mock("sonner", () => ({ toast: { success: h.toast, error: h.toast } }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/growth/decisions", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(h.search) }));

const { ApiError } = await import("@/lib/api");
const { DecisionsScreen } = await import("./decisions-screen");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOUR = 3_600_000;
const ago = (hrs: number) => new Date(Date.now() - hrs * HOUR).toISOString();
const ahead = (hrs: number) => new Date(Date.now() + hrs * HOUR).toISOString();

const op = (campaignRef: string, to: number, from = 10) => ({
  platform: "meta" as const,
  campaignRef,
  op: "set_daily_budget" as const,
  from,
  to,
  description: `Daily budget on ${campaignRef} (Meta Ads): ${from} to ${to}`,
});

const decision = (over: Partial<DecisionView> = {}): DecisionView => ({
  id: `d-${Math.random().toString(36).slice(2, 8)}`,
  kind: "budget_move",
  source: { engine: "optimizer" },
  title: "Move budget to Spring sale",
  summary: "Cost per outcome is lower there.",
  ops: [op("Spring sale", 12)],
  needsPerson: true,
  status: "proposed",
  expiresAt: ahead(48),
  delivery: {},
  createdAt: ago(3),
  ...over,
});

const page = (queue: DecisionQueue, decisions: DecisionView[], over: Partial<DecisionsResponse> = {}): DecisionsResponse => ({
  queue,
  decisions,
  blocks: [],
  waiting: [],
  counts: { open: 2, done: 1, blocked: 1, waiting: 2, approved: 0, not_now: 0, by_peakhour: 1 },
  ...over,
});

let routes: Partial<Record<DecisionQueue, DecisionsResponse | Error>>;
function serve() {
  h.get.mockImplementation(async (path: string) => {
    if (path.includes("rate-card")) return { useCases: [] };
    if (path.includes("/rules")) throw new ApiError("NOT_FOUND", "no rules", 404);
    const one = /\/decisions\/([a-f0-9]{24})$/.exec(path)?.[1];
    if (one) {
      if (!h.decisionById[one]) throw new ApiError("NOT_FOUND", "no such decision", 404);
      return { decision: h.decisionById[one] };
    }
    const q = (/status=(\w+)/.exec(path)?.[1] ?? "open") as DecisionQueue;
    // The four tabs read their own queues; these specs plan the older two-way split, so Waiting on you is the open route and Done by Peakhour the done one.
    const r = routes[q] ?? routes[q === "waiting" || q === "not_now" ? "open" : q === "by_peakhour" ? "done" : q];
    if (r instanceof Error) throw r;
    if (!r) throw new Error(`unplanned GET ${path}`);
    return r;
  });
}

let root: Root;
let host: HTMLElement;

async function flush() {
  for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <DecisionsScreen />
      </QueryClientProvider>,
    );
  });
  await flush();
}

const text = () => document.body.textContent ?? "";
const button = (label: string | RegExp) =>
  [...document.body.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? ""))) as HTMLButtonElement | undefined;
async function click(label: string | RegExp) {
  const b = button(label);
  expect(b, `a button "${String(label)}"`).toBeDefined();
  await act(async () => {
    b!.click();
  });
  await flush();
}
const posts = () => h.post.mock.calls.map((c) => c[0]);

beforeEach(() => {
  h.get.mockReset();
  h.post.mockReset();
  h.toast.mockReset();
  routes = {};
  h.search = "";
  h.decisionById = {};
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("live data", () => {
  it("★shows the api's queue, with no preview banner, and tab counts from the api", async () => {
    routes.open = page("open", [decision({ title: "Move budget to Spring sale" })]);
    serve();
    await mount();
    expect(text()).toContain("Move budget to Spring sale");
    expect(text()).not.toContain("Preview data");
    expect(text()).toContain("Waiting on you2");
    expect(text()).toContain("Done by Peakhour1");
    expect(text()).toContain("Blocked1");
    expect(h.get.mock.calls.some((c) => c[0].includes("status=waiting"))).toBe(true);
  });

  it("★a preview is shown only on 501 NOT_BUILT: a 500 and a 403 are errors, not sample data", async () => {
    for (const err of [new ApiError("INTERNAL", "boom", 500), new ApiError("FORBIDDEN", "no", 403)]) {
      routes = { open: err };
      serve();
      await mount();
      expect(text()).not.toContain("Preview data");
      expect(text()).not.toContain("Himalayan");
      expect(text()).toContain("Couldn't load your decisions");
      act(() => root.unmount());
      host.remove();
    }
    routes = { open: new ApiError(NOT_BUILT, "not built", 501, undefined, { row: "H2" }) };
    serve();
    await mount();
    expect(text()).toContain("Preview data");
  });

  it("★a preview's buttons are off and nothing is sent", async () => {
    routes = { open: new ApiError(NOT_BUILT, "not built", 501, undefined, { row: "H2" }) };
    serve();
    await mount();
    expect(button("Approve")!.disabled).toBe(true);
    expect(text()).toContain("Preview data: nothing is sent.");
    await click("Approve");
    expect(h.post).not.toHaveBeenCalled();
  });

  it("pages: Show older asks for the cursor and appends", async () => {
    const first = decision({ id: "d-new", title: "Newest decision" });
    const older = decision({ id: "d-old", title: "Older decision", createdAt: ago(30) });
    h.get.mockImplementation(async (path: string) => {
      if (path.includes("rate-card")) return { useCases: [] };
    if (path.includes("/rules")) throw new ApiError("NOT_FOUND", "no rules", 404);
      if (path.includes("cursor=c1")) return page("open", [older]);
      return page("open", [first], { nextCursor: "c1" });
    });
    await mount();
    expect(text()).toContain("Newest decision");
    expect(text()).not.toContain("Older decision");
    await click("Show older");
    expect(h.get.mock.calls.some((c) => c[0].includes("status=waiting") && c[0].includes("cursor=c1"))).toBe(true);
    expect(text()).toContain("Newest decision");
    expect(text()).toContain("Older decision");
    expect(button("Show older")).toBeUndefined();
  });
});

describe("PL-4: the engine's goal proposals are plan changes", () => {
  it("★a seasonal goal the engine proposes reads as a plan change in the list and on the card, with its own words and no 'mandate'", async () => {
    const d = decision({ id: "d-season", kind: "mandate_change", source: { engine: "playbook" }, ops: [], title: "Diwali push for Hotels", summary: "Diwali push for Hotels: 23 Nov to 7 Dec, 25% of your budget. Your other goals share the rest while it runs." });
    routes.open = page("open", [d]);
    serve();
    await mount();
    expect(text()).toContain("Plan change");
    expect(text()).toContain("Diwali push for Hotels");
    expect(text()).toContain("25% of your budget");
    expect(text()).not.toMatch(/mandate/i);
  });

  it("the badge for a decision inside the merchant's own rules says plan, not mandate", async () => {
    routes.open = page("open", [decision({ id: "d-auto", needsPerson: false })]);
    serve();
    await mount();
    expect(text()).toContain("Within your plan");
    expect(text()).not.toMatch(/mandate/i);
  });
});

describe("answering", () => {
  it("★Hold and Reject send their routes and say what happened", async () => {
    const d = decision({ id: "d1" });
    routes.open = page("open", [d]);
    serve();
    h.post.mockResolvedValue({ status: "held" });
    await mount();
    await click("Not now");
    expect(posts()).toEqual(["/v1/growth/v2/decisions/d1/hold"]);
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("Not now"));
    await click("Reject");
    expect(posts()).toEqual(["/v1/growth/v2/decisions/d1/hold", "/v1/growth/v2/decisions/d1/reject"]);
  });

  it("★a decision that spends asks to be confirmed first: Approve opens the dialog, and only Confirm sends", async () => {
    const d = decision({ id: "d2", kind: "budget_raise", ops: [op("Spring sale", 12), op("Autumn", 20, 15)] });
    routes.open = page("open", [d]);
    serve();
    h.post.mockResolvedValue({ status: "applied" });
    await mount();
    await click("Approve");
    expect(h.post).not.toHaveBeenCalled();
    expect(text()).toMatch(/(Apply|Start) this change[?]/);
    // The dialog lists what will change, in the api's words.
    expect(document.body.querySelector("[role=alertdialog]")!.textContent).toContain("Daily budget on Autumn (Meta Ads): 15 to 20");
    await click("Cancel");
    expect(h.post).not.toHaveBeenCalled();
    await click("Approve");
    await click(/^Yes, /);
    expect(posts()).toEqual(["/v1/growth/v2/decisions/d2/approve"]);
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("Approved"));
  });

  it("★anything that touches a platform asks first, whatever its kind", async () => {
    const d = decision({ id: "d2b", kind: "campaign_pause", ops: [{ ...op("Spring sale", 0), op: "set_status" as const, description: "Pause Spring sale (Meta Ads)" }] });
    routes.open = page("open", [d]);
    serve();
    await mount();
    await click("Approve");
    expect(h.post).not.toHaveBeenCalled();
    expect(document.body.querySelector("[role=alertdialog]")!.textContent).toContain("Pause Spring sale (Meta Ads)");
  });

  it("the toast says what the api said happened: scheduled steps are not 'applied'", async () => {
    const d = decision({ id: "d2c", kind: "content_adjustment", ops: [] });
    routes.open = page("open", [d]);
    serve();
    h.post.mockResolvedValue({ status: "applied", scheduled: [{}, {}] });
    await mount();
    await click("Approve");
    expect(h.toast).toHaveBeenCalledWith("Approved. The first step is applied and the rest are scheduled.");
  });

  it("a decision that spends nothing is approved at once, with no dialog", async () => {
    const d = decision({ id: "d3", kind: "content_adjustment", ops: [] });
    routes.open = page("open", [d]);
    serve();
    h.post.mockResolvedValue({ status: "applied" });
    await mount();
    await click("Approve");
    expect(posts()).toEqual(["/v1/growth/v2/decisions/d3/approve"]);
    expect(text()).not.toMatch(/(Apply|Start) this change[?]/);
  });

  it.each([
    ["NEEDS_REAUTH", "needs to be reconnected", "/dashboard/integrations", "Reconnect"],
    ["ADS_HALTED", "Ads are paused for this business", "/dashboard/settings/autonomy", "Change in Settings › Autonomy"],
    ["QUIET_HOURS", "Will apply after quiet hours", undefined, undefined],
    ["GOVERNOR_HOLD", "Waiting for the platform to finish learning", undefined, undefined],
  ])("★a 409 %s renders its action", async (code, sentence, href, linkText) => {
    const d = decision({ id: "d4", kind: "content_adjustment", ops: [] });
    routes.open = page("open", [d]);
    serve();
    h.post.mockRejectedValue(new ApiError(code, "the api's own sentence", 409, "req-1", { status: "held" }));
    await mount();
    await click("Approve");
    const alert = document.body.querySelector("[role=alert]");
    expect(alert, "a notice on the card").not.toBeNull();
    expect(alert!.textContent).toContain(sentence);
    expect(alert!.textContent).not.toContain("the api's own sentence");
    const link = alert!.querySelector("a");
    if (href) {
      expect(link!.getAttribute("href")).toBe(href);
      expect(link!.textContent).toBe(linkText);
    } else {
      expect(link).toBeNull();
    }
    // Said as a toast too: the card may be gone by the time the queues are read again.
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining(sentence));
    // The queues are read again: a refused approve can have sent the decision back to held.
    const opens = h.get.mock.calls.filter((c) => c[0].includes("status=waiting")).length;
    expect(opens).toBeGreaterThanOrEqual(2);
  });

  it("★a refusal's notice goes once the refetch shows the decision has moved on", async () => {
    const d = decision({ id: "d4b", kind: "content_adjustment", ops: [] });
    routes.open = page("open", [d]);
    serve();
    h.post.mockRejectedValue(new ApiError("ALREADY_DECIDED", "x", 409));
    await mount();
    // After the answer is refused the queue is read again, and the decision is no longer waiting on anyone.
    routes.open = page("open", [{ ...d, status: "applied" }]);
    await click("Approve");
    expect(document.body.querySelector("[role=alert]")).toBeNull();
    expect(h.toast).toHaveBeenCalledWith("This was already answered. The list has been refreshed.");
  });

  it("a held decision can be approved again, and offers no Hold", async () => {
    const d = decision({ id: "d5", status: "held", kind: "content_adjustment", ops: [] });
    routes.open = page("open", [d]);
    serve();
    h.post.mockResolvedValue({ status: "applied" });
    await mount();
    expect(text()).toContain("On hold");
    expect(button("Not now")).toBeUndefined();
    expect(button("Approve")!.disabled).toBe(false);
    await click("Approve");
    expect(posts()).toEqual(["/v1/growth/v2/decisions/d5/approve"]);
  });

  it("★an expired decision cannot be approved, held or rejected", async () => {
    const d = decision({ id: "d6", expiresAt: ago(2) });
    routes.open = page("open", [d]);
    serve();
    await mount();
    expect(text()).toContain("This expired and nothing changed.");
    for (const label of ["Approve", "Not now", "Reject"]) expect(button(label)!.disabled, label).toBe(true);
    await click("Approve");
    expect(h.post).not.toHaveBeenCalled();
  });
});

describe("the four tabs and More filters (GROWTHW)", () => {
  it("★the tabs are Waiting on you, Approved, Not now and Done by Peakhour (then Blocked), each reading its own queue", async () => {
    routes.open = page("open", [decision({ title: "Boost the cardamom post" })]);
    routes.approved = page("approved", [decision({ id: "ap1", title: "Add a keyword", status: "applied", decidedBy: { via: "inapp", at: ago(5), name: "Tara" } })]);
    routes.not_now = page("not_now", [decision({ id: "nn1", title: "Raise hampers to 900 a day", status: "held" })]);
    serve();
    await mount();
    const chips = [...document.body.querySelectorAll('[role="toolbar"] button[aria-pressed]')].map((b) => b.textContent?.replace(/\d+$/, ""));
    expect(chips).toEqual(["Waiting on you", "Approved", "Not now", "Done by Peakhour", "Blocked"]);
    await click(/^Approved/);
    expect(h.get.mock.calls.some((c) => c[0].includes("status=approved"))).toBe(true);
    expect(text()).toContain("Add a keyword");
    expect(text()).toContain("Approved by Tara");
    expect(text()).not.toContain("Boost the cardamom post");
    await click(/^Not now/);
    expect(h.get.mock.calls.some((c) => c[0].includes("status=not_now"))).toBe(true);
    expect(text()).toContain("Raise hampers to 900 a day");
  });

  it("★a row keeps its summary beside the status line, and a decision the engine sent back is not called Not now", async () => {
    routes.open = page("open", [decision()]);
    routes.not_now = page("not_now", [
      decision({ id: "nn1", title: "Parked by a person", summary: "Cost per outcome is lower there.", status: "held", decidedBy: { via: "inapp", at: ago(5) } }),
      decision({ id: "nn2", title: "Sent back by the engine", summary: "A raise on hampers.", status: "held", sentBack: true, decidedBy: { via: "inapp", at: ago(4) } }),
    ]);
    serve();
    await mount();
    await click(/^Not now/);
    const row = (title: string) => [...document.body.querySelectorAll("li")].find((l) => l.textContent?.includes(title))?.textContent ?? "";
    expect(row("Parked by a person")).toContain("Not now");
    expect(row("Parked by a person")).toContain("Cost per outcome is lower there.");
    expect(row("Parked by a person")).not.toContain("Sent back");
    expect(row("Sent back by the engine")).toContain("Sent back: it did not go through");
    expect(row("Sent back by the engine")).toContain("A raise on hampers.");
    expect(row("Sent back by the engine")).not.toContain("Not now");
  });

  it("★the Blocked tab says nothing is blocked even while a channel filter from another tab is set", async () => {
    const google = decision({ id: "g1", title: "Raise a Google budget", ops: [{ platform: "google_ads", campaignRef: "c2", op: "set_daily_budget", from: 10, to: 12, description: "x" }] });
    routes.open = page("open", [google]);
    routes.blocked = page("blocked", [], { blocks: [] });
    serve();
    await mount();
    await click("More filters");
    const channel = document.body.querySelector("select") as HTMLSelectElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(channel, "meta");
      channel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    await click(/^Blocked/);
    expect(text()).toContain("Nothing is blocked");
    expect(text()).not.toContain("matches the filters");
  });

  it("★a link to a held decision opens Not now, with that decision selected, not Waiting on you", async () => {
    const held = decision({ id: "0123456789abcdef01234567", title: "Parked hampers raise", status: "held", decidedBy: { via: "inapp", at: ago(5) } });
    h.decisionById[held.id] = held;
    h.search = `item=${held.id}`;
    routes.open = page("open", [decision({ title: "Something waiting" })]);
    routes.not_now = page("not_now", [decision({ title: "Another parked one", status: "held" }), held]);
    serve();
    await mount();
    expect(h.get.mock.calls.some((c) => c[0].includes("status=not_now"))).toBe(true);
    const pressed = [...document.body.querySelectorAll('[role="toolbar"] button[aria-pressed="true"]')].map((b) => b.textContent?.replace(/\d+$/, ""));
    expect(pressed).toEqual(["Not now"]);
    expect(document.body.querySelector('[aria-current="true"]')?.textContent).toContain("Parked hampers raise");
  });

  it("?tab= is taken as it is, and a linked decision outside the rows read is fetched and drawn", async () => {
    const old = decision({ id: "0123456789abcdef01234568", title: "An old one on another page", status: "held", decidedBy: { via: "inapp", at: ago(5) } });
    h.decisionById[old.id] = old;
    h.search = `tab=not_now&item=${old.id}`;
    routes.open = page("open", [decision()]);
    routes.not_now = page("not_now", [decision({ title: "A recent parked one", status: "held" })]);
    serve();
    await mount();
    expect(h.get.mock.calls.some((c) => /decisions\/0123456789abcdef01234568$/.test(c[0]))).toBe(true);
    expect(text()).toContain("An old one on another page");
    expect(text()).toContain("A recent parked one");
  });

  it("★More filters narrows the list by channel and says when nothing matches, without hiding the rest for good", async () => {
    const meta = decision({ id: "m1", title: "Move budget on Meta", ops: [{ platform: "meta", campaignRef: "c1", op: "set_daily_budget", from: 10, to: 8, description: "x" }] });
    const google = decision({ id: "g1", title: "Raise a Google budget", ops: [{ platform: "google_ads", campaignRef: "c2", op: "set_daily_budget", from: 10, to: 12, description: "x" }] });
    routes.open = page("open", [meta, google]);
    serve();
    await mount();
    expect(text()).toContain("Move budget on Meta");
    expect(text()).toContain("Raise a Google budget");
    await click("More filters");
    const channel = document.body.querySelector("select") as HTMLSelectElement;
    expect(channel).not.toBeNull();
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(channel, "google_ads");
      channel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(text()).toContain("Raise a Google budget");
    expect(text()).not.toContain("Move budget on Meta");
    await click("Clear filters");
    expect(text()).toContain("Move budget on Meta");
  });
});

describe("undo", () => {
  it("★is offered while the window is open, sends undo, and says how long is left", async () => {
    const d = decision({ id: "d7", status: "applied", undoUntil: ahead(5.5), decidedBy: { via: "inapp", at: ago(18) } });
    routes.done = page("done", [d]);
    routes.open = page("open", []);
    serve();
    h.post.mockResolvedValue({ status: "reverted", reverted: 1 });
    await mount();
    await click(/^Done/);
    expect(text()).toContain("You can undo this for another 5 hours.");
    await click(/Undo/);
    expect(posts()).toEqual(["/v1/growth/v2/decisions/d7/undo"]);
    expect(h.toast).toHaveBeenCalledWith(expect.stringContaining("Undone"));
  });

  it("★is gone once the window ends, and the card says so", async () => {
    const d = decision({ id: "d8", status: "applied", undoUntil: ago(1) });
    const none = decision({ id: "d9", status: "applied", title: "Protective pause" });
    routes.done = page("done", [d, none]);
    routes.open = page("open", []);
    serve();
    await mount();
    await click(/^Done/);
    expect(button(/Undo/)).toBeUndefined();
    expect(text()).toContain("The 24-hour undo window has passed.");
  });

  it("an undo the api refuses names its reason on the card", async () => {
    const d = decision({ id: "d10", status: "applied", undoUntil: ahead(3) });
    routes.done = page("done", [d]);
    routes.open = page("open", []);
    serve();
    h.post.mockRejectedValue(new ApiError("CAMPAIGN_CHANGED_SINCE", "Another decision changed Spring sale since.", 409, "r", { blockingDecisionId: "x" }));
    await mount();
    await click(/^Done/);
    await click(/Undo/);
    expect(document.body.querySelector("[role=alert]")!.textContent).toContain("Another decision changed Spring sale since.");
  });
});

describe("what a card shows", () => {
  it("★all four seats, 'Also sent to WhatsApp', and the steps timeline", async () => {
    const d = decision({
      id: "d11",
      status: "applied",
      undoUntil: ahead(10),
      council: {
        strategist: { model: "anthropic/claude-sonnet-4.5", text: "The case for." },
        critic: { model: "google/gemini-2.5-pro", text: "The case against." },
        chair: { text: "Do the smaller one." },
        risk: { checks: [{ key: "ceiling", pass: true, detail: "Under the ceiling" }] },
      },
      delivery: { inAppAt: ago(20), whatsapp: { template: "growth_decision", sentAt: "2026-10-26T09:05:00Z" } },
      steps: [
        { op: op("Spring sale", 14), dueAt: ago(10), status: "applied", appliedAt: "2026-10-26T10:00:00Z" },
        { op: op("Spring sale", 16), dueAt: ahead(60), status: "scheduled" },
        { op: op("Spring sale", 18), dueAt: ahead(130), status: "cancelled" },
      ],
    });
    routes.done = page("done", [d]);
    routes.open = page("open", []);
    serve();
    await mount();
    await click(/^Done/);
    for (const who of ["The case for", "The case against", "Final call", "Safety checks"]) {
      expect(document.body.querySelector(`[aria-label="${who}"]`), who).not.toBeNull();
    }
    expect(text()).toContain("anthropic/claude-sonnet-4.5");
    expect(text()).toContain("google/gemini-2.5-pro");
    expect(text()).toContain("Also sent to WhatsApp on 26 Oct");
    const steps = document.body.querySelector('[aria-label="Steps of this move"]')!;
    expect(steps.textContent).toContain("Applied 26 Oct");
    expect(steps.textContent).toContain("Daily budget on Spring sale (Meta Ads): 10 to 14");
    expect(steps.textContent).toMatch(/Due \d+ \w+/);
    expect(steps.textContent).toContain("Cancelled");
  });

  it("a decision never sent to WhatsApp does not claim it was", async () => {
    routes.open = page("open", [decision()]);
    serve();
    await mount();
    expect(text()).not.toContain("Also sent to WhatsApp");
  });
});

describe("the blocked tab", () => {
  it("★reads the blocked queue and lists the guardrail blocks, CEILING_EXCEEDED included", async () => {
    const block: GuardrailBlockView = {
      id: "CEILING_EXCEEDED:meta",
      code: "CEILING_EXCEEDED",
      platform: "meta",
      title: "A budget increase on Meta Ads was refused: it would take you over your monthly ceiling",
      message: "A raise would take October over 3000.",
      count: 2,
      lastAt: "2026-10-25T14:00:00Z",
    };
    routes.open = page("open", [decision()]);
    routes.blocked = page("blocked", [], { blocks: [block] });
    serve();
    await mount();
    await click(/^Blocked/);
    expect(h.get.mock.calls.some((c) => c[0].includes("status=blocked"))).toBe(true);
    expect(text()).toContain("would take you over your monthly ceiling");
    expect(text()).toContain("A raise would take October over 3000.");
    expect(text()).toContain("2 times");
    // A block is not a decision: nothing to approve, and no WhatsApp mock-up.
    expect(button("Approve")).toBeUndefined();
    expect(document.body.querySelector('[aria-label="Same decision on WhatsApp"]')).toBeNull();
  });
});

describe("ask about this decision", () => {
  const ready = async () => {
    routes.open = page("open", [decision({ id: "d12" })]);
    serve();
    await mount();
  };
  const type = async (value: string) => {
    const input = document.body.querySelector('input[aria-label="Ask about this decision"]') as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("★sends the question to the decision's ask route and shows the answer", async () => {
    await ready();
    h.post.mockResolvedValue({ answer: "It moves 2 a day." } satisfies DecisionAskResponse);
    expect(button("Ask")!.disabled).toBe(true);
    await type("Why this one?");
    expect(button("Ask")!.disabled).toBe(false);
    await act(async () => {
      (document.body.querySelector('form[aria-label="Ask about this decision"]') as HTMLFormElement).requestSubmit();
    });
    await flush();
    expect(h.post).toHaveBeenCalledWith("/v1/growth/v2/decisions/d12/ask", { question: "Why this one?" });
    expect(document.body.querySelector("[role=status]")!.textContent).toBe("It moves 2 a day.");
  });

  it("★shows the api's sentence, and no answer, when it refuses one", async () => {
    await ready();
    h.post.mockRejectedValue(new ApiError("ANSWER_REFUSED", "I can't answer that from the numbers on this decision.", 422));
    await type("How much will it earn?");
    await click("Ask");
    expect(document.body.querySelector("[role=alert]")!.textContent).toContain("I can't answer that from the numbers on this decision.");
    expect(document.body.querySelector("[role=status]")).toBeNull();
  });

  it("★the answer goes when the question is edited, so it never reads as the answer to the new one", async () => {
    await ready();
    h.post.mockResolvedValue({ answer: "It moves 2 a day." } satisfies DecisionAskResponse);
    await type("Why this one?");
    await click("Ask");
    expect(document.body.querySelector("[role=status]")).not.toBeNull();
    await type("What about Google?");
    expect(document.body.querySelector("[role=status]")).toBeNull();
  });

  it("will not send a question that is too short", async () => {
    await ready();
    await type("why");
    expect(button("Ask")!.disabled).toBe(true);
  });
});

describe("★changes waiting for Peakhour Summit", () => {
  const waiting = (n: number, over: Partial<WaitingReviewView> = {}): WaitingReviewView => ({
    id: `run-${n}:prop-${n}`,
    runId: `run-${n}`,
    proposalId: `prop-${n}`,
    kind: "budget_raise",
    channel: n === 1 ? "meta" : "google_ads",
    title: `A budget raise for ${n === 1 ? "Meta Ads" : "Google Ads"} is waiting for Peakhour Summit`,
    body: "Nothing was changed on your account. We'll try again within a few hours. There's nothing you need to do.",
    waitingSince: ago(5),
    giveUpAt: ahead(43),
    attempts: n,
    ...over,
  });
  const recheckPath = (n: number) => `/v1/growth/v2/decisions/waiting/run-${n}/prop-${n}/recheck`;

  it("lists them in a 'Waiting for review' section with the owner's words, and no trademark sign", async () => {
    routes.open = page("open", [decision()], { waiting: [waiting(1), waiting(2)] });
    serve();
    await mount();
    const section = document.body.querySelector('[aria-label="Waiting for review"]')!;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain("Waiting for review");
    expect([...section.querySelectorAll("h3")].map((h) => h.textContent)).toEqual([
      "A budget raise for Meta Ads is waiting for Peakhour Summit",
      "A budget raise for Google Ads is waiting for Peakhour Summit",
    ]);
    expect(section.textContent).not.toMatch(/[\u2122\u00ae]/);
    expect(section.textContent).toContain("Nothing was changed on your account. We'll try again within a few hours. There's nothing you need to do.");
    expect(section.textContent).toMatch(/set aside and your next weekly plan will look at it again/);
    // not decisions: no Approve on them
    expect([...section.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Check it again now", "Check it again now"]);
  });

  it("is absent when nothing waits, and absent from the Done tab", async () => {
    routes.open = page("open", [decision()]);
    routes.done = page("done", [], { waiting: [waiting(1)] });
    serve();
    await mount();
    expect(document.body.querySelector('[aria-label="Waiting for review"]')).toBeNull();
    await click(/^Done/);
    expect(document.body.querySelector('[aria-label="Waiting for review"]')).toBeNull();
  });

  it("★'Check it again now' sends ONE request for that change, and says so when it worked", async () => {
    routes.open = page("open", [], { waiting: [waiting(1), waiting(2)] });
    serve();
    h.post.mockResolvedValue({ outcome: "reviewed", decisionId: "d99" });
    await mount();
    const second = [...document.body.querySelectorAll('[aria-label="Waiting for review"] button')][1] as HTMLButtonElement;
    await act(async () => {
      second.click();
    });
    await flush();
    expect(posts()).toEqual([recheckPath(2)]);
    expect(h.toast).toHaveBeenCalledWith("Reviewed. It is in your list to answer.");
  });

  it("★an honest error when it still cannot finish: the api's sentence, nothing claimed, the change still listed", async () => {
    routes.open = page("open", [], { waiting: [waiting(1)] });
    serve();
    const sentence = "Peakhour Summit still couldn't finish checking this change. Nothing was changed on your account. We'll keep trying for up to 48 hours.";
    h.post.mockRejectedValue(new ApiError("REVIEW_STILL_UNAVAILABLE", sentence, 503));
    await mount();
    await click("Check it again now");
    const alert = document.body.querySelector('[aria-label="Waiting for review"] [role=alert]')!;
    expect(alert.textContent).toBe(sentence);
    expect(document.body.querySelector('[aria-label="Waiting for review"]')).not.toBeNull();
    expect(posts()).toEqual([recheckPath(1)]);
  });

  it("a server error says only that nothing was changed; a rate limit says to wait; a non-approver is told who may", async () => {
    routes.open = page("open", [], { waiting: [waiting(1)] });
    serve();
    await mount();
    const alertText = () => document.body.querySelector('[aria-label="Waiting for review"] [role=alert]')?.textContent;
    h.post.mockRejectedValueOnce(new ApiError("REVIEW_FAILED", "raw internal text", 500));
    await click("Check it again now");
    expect(alertText()).toBe("Couldn't check that again just now. Nothing was changed on your account. Try again in a moment.");
    h.post.mockRejectedValueOnce(new ApiError("TOO_SOON", "Peakhour Summit was only just asked about this. Give it a couple of minutes and try again.", 429));
    await click("Check it again now");
    expect(alertText()).toBe("Peakhour Summit was only just asked about this. Give it a couple of minutes and try again.");
    h.post.mockRejectedValueOnce(new ApiError("NOT_AN_APPROVER", "Only the approvers ...", 403));
    await click("Check it again now");
    expect(alertText()).toBe("Only the approvers named for this business can ask for a change to be checked again.");
  });

  it("★two changes that share a proposal id (it is unique only within a run): only the clicked one reads 'Checking…'", async () => {
    routes.open = page("open", [], { waiting: [waiting(1, { proposalId: "same" }), waiting(2, { proposalId: "same" })] });
    serve();
    h.post.mockReturnValue(new Promise(() => {})); // never settles: the click stays pending
    await mount();
    const buttons = () => [...document.body.querySelectorAll('[aria-label="Waiting for review"] button')] as HTMLButtonElement[];
    await act(async () => {
      buttons()[1]!.click();
    });
    await flush();
    expect(buttons().map((b) => b.textContent)).toEqual(["Check it again now", "Checking…"]);
    expect(posts()).toEqual(["/v1/growth/v2/decisions/waiting/run-2/same/recheck"]);
  });

  it("a preview shows the sample but keeps the button off", async () => {
    routes = { open: new ApiError(NOT_BUILT, "not built", 501, undefined, { row: "H2" }) };
    serve();
    await mount();
    const b = button("Check it again now")!;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("Preview data: nothing is sent.");
    await act(async () => {
      b.click();
    });
    expect(h.post).not.toHaveBeenCalled();
  });
});
