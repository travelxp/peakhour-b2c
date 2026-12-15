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
    expect(results).toMatch(/Instagram.*Not sent yet/);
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

  it("a viewer cannot publish", async () => {
    h.role.current = "Viewers can't publish, schedule or reply.";
    await ready();
    expect(button(/Publish now to 2 channels/)!.disabled).toBe(true);
  });
});
