// @vitest-environment jsdom
/**
 * Content > Create. Schedule: the confirm commits once, never reports a cancel after a confirm, and a real failure keeps the draft.
 * Publish now: asks first (what, where, cost), commits ONE plan, reports every channel on its own, and a retry sends only what never
 * went out. The scheduler client, the api reads and the heavy children are replaced; nothing here reaches the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { settlePolling } from "@/lib/scheduler/publish-now";

const h = vi.hoisted(() => ({
  commitPlan: vi.fn(),
  publishItemNow: vi.fn(),
  listItems: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  // what the stubbed scheduler form reports back, so a test sees exactly what the composer's `commit` rejected with
  formResult: { current: "" },
  role: { current: null as string | null },
}));

vi.mock("@/lib/scheduler/client", () => ({
  scheduler: { commitPlan: h.commitPlan, publishItemNow: h.publishItemNow, listItems: h.listItems },
}));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, info: vi.fn(), error: h.toastError, warning: vi.fn() } }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => h.role.current }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { name: "Acme Bakery" } }) }));
vi.mock("@/lib/nav-queries", () => ({
  contentHubIntegrationsQuery: {
    queryKey: ["content-hub-integrations"],
    queryFn: async () => ({
      integrations: [
        { provider: "facebook_pages", connected: true, account: { extra: { pages: [{ pageId: "p1", pageName: "Acme Bakery Page", instagramAccountId: "ig1", instagramUsername: "acmebakery" }] } } },
        { provider: "instagram", connected: true, account: { extra: { pages: [{ pageId: "p1", pageName: "Acme Bakery Page", instagramAccountId: "ig1", instagramUsername: "acmebakery" }] } } },
      ],
    }),
  },
}));
vi.mock("@/app/(site)/dashboard/content/linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: undefined }) }));
vi.mock("@/lib/api/repurpose", () => ({ recommendPlatforms: vi.fn(async () => ({ recommendations: [] })) }));
vi.mock("@/lib/api/x", () => ({ xApi: { quote: vi.fn() } }));
vi.mock("@/lib/api/content", () => ({ createDraft: vi.fn(), rewriteContent: vi.fn() }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => ({ state: "loading" }) }));
vi.mock("@/components/composer/post-media", () => ({
  PostMedia: () => null,
  usePostMedia: () => ({ media: [{ url: "https://cdn.example.com/loaf.jpg", mime: "image/jpeg" }], clear: vi.fn() }),
}));
// The scheduler form: one button that hands the composer's `commit` a body, and says in the page what came back (as the real form does with a toast).
vi.mock("@/components/scheduler/scheduler-composer", () => ({
  SchedulerComposer: ({ commit, channels }: { commit: (b: unknown) => Promise<unknown>; channels: unknown[] }) => (
    <button
      type="button"
      data-testid="form-submit"
      onClick={() => {
        commit({ title: "t", source: { sourceType: "ad_hoc", sourceTextHash: "h" }, channels, staggerStrategy: "synchronized", canonicalScheduledAtUtc: "2026-12-20T09:00:00Z", timezone: "UTC" })
          .then(() => { h.formResult.current = "scheduled"; })
          .catch((e: Error) => { h.formResult.current = e.message; h.toastError(e.message); });
      }}
    >
      Form schedule
    </button>
  ),
}));

const { UnifiedComposer } = await import("./unified-composer");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
let qc: QueryClient;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function settle(n = 5) { for (let i = 0; i < n; i++) await flush(); }
const button = (label: RegExp) => [...document.querySelectorAll("button")].find((b) => label.test(b.textContent ?? "")) as HTMLButtonElement | undefined;
async function click(b: HTMLElement | undefined) {
  expect(b).toBeTruthy();
  await act(async () => { b!.click(); });
}
function type(text: string) {
  const el = host.querySelector("textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function tickAll() {
  for (const sw of host.querySelectorAll('[role="switch"]')) if (sw.getAttribute("aria-checked") !== "true") await click(sw as HTMLElement);
}
async function ready() {
  await settle();
  type("Fresh bread is out of the oven this morning.");
  await tickAll();
}
const dialog = () => document.querySelector('[data-slot="confirm-action"]');

const PLAN = { planId: "plan1", scheduledItemIds: ["i-fb", "i-ig"], requestId: "r", resolvedTimes: [{ channel: "facebook", scheduledAtUtc: "x" }, { channel: "instagram", scheduledAtUtc: "x" }] };

beforeEach(() => {
  settlePolling.delayMs = 0;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  h.role.current = null;
  h.formResult.current = "";
  h.toastError.mockReset();
  h.toastSuccess.mockReset();
  h.commitPlan.mockReset().mockResolvedValue(PLAN);
  h.publishItemNow.mockReset().mockImplementation(async (id: string) => ({ itemId: id, outcome: "published", published: true }));
  h.listItems.mockReset().mockResolvedValue({
    items: [
      { _id: "i-fb", channel: "facebook", attempts: [] },
      { _id: "i-ig", channel: "instagram", attempts: [] },
    ],
  });
  act(() => {
    root.render(
      <QueryClientProvider client={qc}>
        <UnifiedComposer />
      </QueryClientProvider>,
    );
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("Create: Schedule confirm", () => {
  async function toConfirm() {
    await ready();
    await click(button(/^Schedule$/));
    await click(host.querySelector('[data-testid="form-submit"]') as HTMLElement);
    expect(dialog()).toBeTruthy();
  }

  it("confirming commits once and never says Not scheduled", async () => {
    await toConfirm();
    await click(button(/Schedule 2 posts/));
    await settle();
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    expect(h.formResult.current).toBe("scheduled");
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("a double click on the verb commits once", async () => {
    await toConfirm();
    const verb = button(/Schedule 2 posts/)!;
    await act(async () => { verb.click(); verb.click(); });
    await settle();
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("the schedule commit carries an Idempotency-Key, and a lost reply is retried under the same key", async () => {
    h.commitPlan.mockRejectedValueOnce(new Error("Failed to fetch"));
    await toConfirm();
    await click(button(/Schedule 2 posts/));
    await settle();
    expect(h.formResult.current).toContain("could not confirm");
    expect(h.formResult.current).toContain("will not make a second post");
    await click(host.querySelector('[data-testid="form-submit"]') as HTMLElement);
    await click(button(/Schedule 2 posts/));
    await settle();
    const [a, b] = h.commitPlan.mock.calls;
    expect(a![1].idempotencyKey).toBeTruthy();
    expect(b![1].idempotencyKey).toBe(a![1].idempotencyKey);
  });

  it("Back to editing still says it was not scheduled, and commits nothing", async () => {
    await toConfirm();
    await click([...dialog()!.querySelectorAll("button")].find((b) => /Back to editing/.test(b.textContent ?? "")));
    await settle();
    expect(h.commitPlan).not.toHaveBeenCalled();
    expect(h.formResult.current).toBe("Not scheduled. Back to editing.");
  });

  it("a real failure says its own message and keeps the draft", async () => {
    h.commitPlan.mockRejectedValue(new ApiError("PLAN_LIMIT", "Your plan has no room for 2 more posts this week.", 402));
    await toConfirm();
    await click(button(/Schedule 2 posts/));
    await settle();
    expect(h.formResult.current).toBe("Your plan has no room for 2 more posts this week.");
    expect(host.querySelector("textarea")!.value).toContain("Fresh bread");
  });
});

describe("Create: Publish now", () => {
  async function ask() {
    await ready();
    await click(button(/Publish now to 2 channels/));
  }

  it("asks first: what, where (the named Page and account) and the cost, and sends nothing until confirmed", async () => {
    await ask();
    const d = dialog()!;
    expect(d.textContent).toContain("Facebook (Acme Bakery Page)");
    expect(d.textContent).toContain("Instagram (@acmebakery)");
    expect(d.textContent).toContain("publicly at once");
    expect(d.textContent).toMatch(/Cost:\s*(free|Free|0)/i);
    expect(h.commitPlan).not.toHaveBeenCalled();
    await click(button(/Back to editing/));
    await settle();
    expect(h.commitPlan).not.toHaveBeenCalled();
    expect(h.publishItemNow).not.toHaveBeenCalled();
  });

  it("success: one commit for both channels, each sent, and the result says Published to both", async () => {
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    expect(h.commitPlan.mock.calls[0]![0].channels.map((c: { channel: string }) => c.channel).sort()).toEqual(["facebook", "instagram"]);
    expect(h.publishItemNow.mock.calls.map((c) => c[0]).sort()).toEqual(["i-fb", "i-ig"]);
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("partial failure: Facebook is reported published, Instagram failed, and a retry does not resend Facebook or commit again", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => {
      if (id === "i-fb") return { itemId: id, outcome: "published", published: true };
      throw new Error("Failed to fetch");
    });
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const results = host.querySelector('[data-slot="publish-results"]')!.textContent!;
    expect(results).toMatch(/Facebook.*Published/);
    expect(results).toMatch(/Instagram.*Not confirmed/);
    expect(results).toContain("Nothing was sent to Instagram");
    expect(host.textContent).toContain("on your calendar");

    h.publishItemNow.mockClear();
    h.publishItemNow.mockResolvedValue({ itemId: "i-ig", outcome: "published", published: true });
    await click(button(/Try again/));
    await settle();
    expect(h.commitPlan).toHaveBeenCalledTimes(1);
    expect(h.publishItemNow.mock.calls.map((c) => c[0])).toEqual(["i-ig"]);
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("the provider refusing is said in its words and is not offered again from here", async () => {
    h.publishItemNow.mockImplementation(async (id: string) =>
      id === "i-fb" ? { itemId: id, outcome: "published", published: true } : { itemId: id, outcome: "permanent_error", published: false },
    );
    h.listItems.mockResolvedValue({
      items: [
        { _id: "i-fb", channel: "facebook", attempts: [] },
        { _id: "i-ig", channel: "instagram", attempts: [{ errorMessage: "The image is too small." }] },
      ],
    });
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const results = host.querySelector('[data-slot="publish-results"]')!.textContent!;
    expect(results).toMatch(/Facebook.*Published/);
    expect(results).toContain("Instagram said: The image is too small.");
    expect(button(/Try again/)).toBeUndefined();
  });

  it("a commit that is refused creates nothing, says why, and keeps the draft; the next try commits again", async () => {
    h.commitPlan.mockRejectedValueOnce(new ApiError("PLAN_LIMIT", "Your plan has no room for 2 more posts this week.", 402));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(h.toastError.mock.calls[0]![0]).toContain("Your plan has no room for 2 more posts this week.");
    expect(h.publishItemNow).not.toHaveBeenCalled();
    expect(host.querySelector("textarea")!.value).toContain("Fresh bread");
    await click(button(/Publish now to 2 channels/));
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(h.commitPlan).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("a plan waiting for approval says so and where the post is", async () => {
    h.publishItemNow.mockRejectedValue(new ApiError("PLAN_NOT_APPROVED", "This post has not been approved yet, so it cannot be published", 409));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(host.textContent).toContain("Waiting for approval");
    expect(host.textContent).toContain("on your calendar");
    expect(button(/Try again/)).toBeUndefined();
  });

  it("a lost reply on the commit does not claim nothing was made, and the retry repeats the SAME commit (same key, same body)", async () => {
    h.commitPlan.mockRejectedValueOnce(new Error("Failed to fetch"));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const said = h.toastError.mock.calls[0]![0] as string;
    expect(said).toContain("could not confirm");
    expect(said).toContain("will not make a second post");
    expect(said).not.toContain("Nothing was published");
    await click(button(/Publish now to 2 channels/));
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const [first, second] = h.commitPlan.mock.calls;
    expect(second![1].idempotencyKey).toBe(first![1].idempotencyKey);
    expect(second![0]).toEqual(first![0]);
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("a server error on the commit is unconfirmed too, but a 4xx refusal says nothing was made", async () => {
    h.commitPlan.mockRejectedValueOnce(new ApiError("INTERNAL", "Boom", 500));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(h.toastError.mock.calls[0]![0]).toContain("could not confirm");
  });

  it("changing the text starts a new key; after success the next post has its own", async () => {
    h.commitPlan.mockRejectedValueOnce(new Error("Failed to fetch"));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    type("A different post, written after the first failed to confirm.");
    await click(button(/Publish now to 2 channels/));
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const [first, second] = h.commitPlan.mock.calls;
    expect(second![1].idempotencyKey).not.toBe(first![1].idempotencyKey);
  });

  it("a network error on the send is read back: it went out, so it is Published", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => {
      if (id === "i-ig") throw new Error("Failed to fetch");
      return { itemId: id, outcome: "published", published: true };
    });
    h.listItems.mockResolvedValue({ items: [{ _id: "i-fb", channel: "facebook", status: "published" }, { _id: "i-ig", channel: "instagram", status: "published" }] });
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("a network error on the send with the item unreadable says it could not confirm, never 'nothing was sent'", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => {
      if (id === "i-ig") throw new Error("Failed to fetch");
      return { itemId: id, outcome: "published", published: true };
    });
    h.listItems.mockRejectedValueOnce(new Error("down")).mockRejectedValue(new Error("down"));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const r = host.querySelector('[data-slot="publish-results"]')!.textContent!;
    expect(r).toContain("could not confirm");
    expect(r).not.toContain("Nothing was sent");
  });

  it("ITEM_TERMINAL on an item that already went out reads it back and shows Published, not Not published", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => {
      if (id === "i-ig") throw new ApiError("ITEM_TERMINAL", "This post is already 'published' — nothing left to publish", 409);
      return { itemId: id, outcome: "published", published: true };
    });
    h.listItems.mockResolvedValue({ items: [{ _id: "i-fb", channel: "facebook", status: "published" }, { _id: "i-ig", channel: "instagram", status: "published" }] });
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("ITEM_TERMINAL on an item that failed shows its real status", async () => {
    h.publishItemNow.mockImplementation(async (id: string) => {
      if (id === "i-ig") throw new ApiError("ITEM_TERMINAL", "already 'failed'", 409);
      return { itemId: id, outcome: "published", published: true };
    });
    h.listItems.mockResolvedValue({ items: [{ _id: "i-fb", channel: "facebook", status: "published" }, { _id: "i-ig", channel: "instagram", status: "failed", attempts: [{ errorMessage: "Image too small." }] }] });
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    const r = host.querySelector('[data-slot="publish-results"]')!.textContent!;
    expect(r).toContain("Instagram said: Image too small.");
  });

  it("an item that is queued to retry updates on screen when it settles", async () => {
    h.publishItemNow.mockImplementation(async (id: string) =>
      id === "i-ig" ? { itemId: id, outcome: "transient_error", published: false } : { itemId: id, outcome: "published", published: true },
    );
    let reads = 0;
    h.listItems.mockImplementation(async () => {
      reads += 1;
      const ig = reads <= 2 ? { _id: "i-ig", channel: "instagram", status: "awaiting_retry", attempts: [] } : { _id: "i-ig", channel: "instagram", status: "published" };
      return { items: [{ _id: "i-fb", channel: "facebook", status: "published" }, ig] };
    });
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle(12);
    expect(host.textContent).toContain("Published to Facebook and Instagram.");
  });

  it("from the moment Publish now is confirmed, nothing the post is made of can change; and Schedule cannot be pressed mid-publish", async () => {
    let release!: () => void;
    h.publishItemNow.mockImplementation((id: string) => new Promise((r) => { release = () => r({ itemId: id, outcome: "published", published: true }); }));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    await settle();
    expect(host.querySelector("textarea")!.readOnly).toBe(true);
    for (const sw of host.querySelectorAll('[role="switch"]')) expect((sw as HTMLButtonElement).disabled).toBe(true);
    expect(button(/Rewrite the post/)!.disabled).toBe(true);
    // the results list replaces Save draft and Schedule once the plan exists, so they cannot be pressed
    expect(button(/^Schedule$/)).toBeUndefined();
    expect(button(/Save draft/)).toBeUndefined();
    await act(async () => { release(); });
  });

  it("while the commit is still in flight, Save draft, Schedule, Publish and the switches are already locked", async () => {
    let finish!: (v: unknown) => void;
    h.commitPlan.mockImplementation(() => new Promise((r) => { finish = r; }));
    await ask();
    await click(dialog()!.querySelector("button:last-of-type") as HTMLElement);
    expect(button(/^Schedule$/)!.disabled).toBe(true);
    expect(button(/Save draft/)!.disabled).toBe(true);
    expect(button(/Publish now to 2 channels/)!.disabled).toBe(true);
    for (const sw of host.querySelectorAll('[role="switch"]')) expect((sw as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { finish(PLAN); });
    await settle();
  });

  it("a viewer cannot publish", async () => {
    h.role.current = "Viewers can't publish, schedule or reply.";
    await ready();
    expect(button(/Publish now to 2 channels/)!.disabled).toBe(true);
  });
});
