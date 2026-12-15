// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";

/** INBOX: the reply-area parts, driven through the real hooks with only the api, the toasts and the signed-in business replaced. */

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: h.get, post: h.post } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [], business: { _id: "b1" } }) }));

const { TakeOverBar, TeachAssistantCard, ThreadUnavailable, WithPersonBanner } = await import("./reply-clarity");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const T = "whatsapp:111:919800000000";
let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  h.post.mockResolvedValue({ entry: { id: "e1" } });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
async function mount(el: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<QueryClientProvider client={client}>{el}</QueryClientProvider>));
  await settle();
}
const button = (label: string) => Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;
async function type(el: HTMLTextAreaElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("the banner", () => {
  it("shows its words as a status line", async () => {
    await mount(<WithPersonBanner text="With a person since 10:32. Joseph took over, so the assistant stays silent until someone hands it back." />);
    expect(host.querySelector('[role="status"]')?.textContent).toContain("Joseph took over");
  });
});

describe("Take over", () => {
  it("posts the existing handoff route for the thread", async () => {
    await mount(<TakeOverBar threadId={T} disabled={false} />);
    act(() => button("Take over")!.click());
    await settle();
    expect(h.post).toHaveBeenCalledWith(`/v1/meta/whatsapp/conversations/${encodeURIComponent(T)}/handoff`);
    expect(h.success).toHaveBeenCalled();
  });
  it("says why when it is refused", async () => {
    h.post.mockRejectedValueOnce(new Error("boom"));
    await mount(<TakeOverBar threadId={T} disabled={false} />);
    act(() => button("Take over")!.click());
    await settle();
    expect(h.error).toHaveBeenCalledOnce();
  });
  it("is off while a reply is being sent", async () => {
    await mount(<TakeOverBar threadId={T} disabled />);
    expect(button("Take over")!.disabled).toBe(true);
  });
});

describe("when the chat has not loaded", () => {
  it("shows a skeleton while loading", async () => {
    await mount(<ThreadUnavailable gate={{ kind: "loading" }} onRetry={() => {}} retrying={false} />);
    expect(host.querySelector('[data-testid="thread-loading"]')).not.toBeNull();
  });
  it("says why on an error and Try again re-reads", async () => {
    const retry = vi.fn();
    await mount(<ThreadUnavailable gate={{ kind: "error", reason: "Couldn't load this chat, so you can't reply yet" }} onRetry={retry} retrying={false} />);
    expect(host.textContent).toContain("Couldn't load this chat, so you can't reply yet");
    act(() => button("Try again")!.click());
    expect(retry).toHaveBeenCalledOnce();
  });
  it("says why while offline, with nothing to retry", async () => {
    await mount(<ThreadUnavailable gate={{ kind: "paused", reason: "Waiting for a connection, so you can't reply yet." }} onRetry={() => {}} retrying={false} />);
    expect(host.textContent).toContain("Waiting for a connection");
    expect(button("Try again")).toBeUndefined();
  });
});

describe("Teach the assistant this answer?", () => {
  const offer = { key: "k1", question: "Do you ship to Pune?", answer: "Yes, in 2 days." };
  function setup() {
    const store = createComposerStore();
    store.update(T, { teach: offer });
    return store;
  }
  it("is prefilled with the question and the reply, and saves nothing by itself", async () => {
    await mount(<TeachAssistantCard threadId={T} store={setup()} offer={offer} />);
    expect((host.querySelector('textarea[aria-label="Customer question"]') as HTMLTextAreaElement).value).toBe("Do you ship to Pune?");
    expect((host.querySelector('textarea[aria-label="Your reply"]') as HTMLTextAreaElement).value).toBe("Yes, in 2 days.");
    expect(h.post).not.toHaveBeenCalled();
  });
  it("saves the edited words to the knowledge route and closes", async () => {
    const store = setup();
    await mount(<TeachAssistantCard threadId={T} store={store} offer={offer} />);
    await type(host.querySelector('textarea[aria-label="Customer question"]') as HTMLTextAreaElement, "Do you deliver to Pune?");
    act(() => button("Save to Knowledge")!.click());
    await settle();
    expect(h.post).toHaveBeenCalledWith("/v1/kb/entries", { title: "Do you deliver to Pune?", content: "Yes, in 2 days.", tags: [], channels: [] });
    expect(store.get(T).teach).toBeNull();
    expect(h.success).toHaveBeenCalled();
  });
  it("Not now dismisses it without saving, and the offer is gone from the thread's memory", async () => {
    const store = setup();
    await mount(<TeachAssistantCard threadId={T} store={store} offer={offer} />);
    act(() => button("Not now")!.click());
    expect(h.post).not.toHaveBeenCalled();
    expect(store.get(T).teach).toBeNull();
  });
  it("cannot save an empty answer, and keeps the card open with the api's reason when the save fails", async () => {
    const store = setup();
    await mount(<TeachAssistantCard threadId={T} store={store} offer={offer} />);
    await type(host.querySelector('textarea[aria-label="Your reply"]') as HTMLTextAreaElement, "  ");
    expect(button("Save to Knowledge")!.disabled).toBe(true);
    await type(host.querySelector('textarea[aria-label="Your reply"]') as HTMLTextAreaElement, "Yes.");
    h.post.mockRejectedValueOnce(new Error("Your knowledge base is full"));
    act(() => button("Save to Knowledge")!.click());
    await settle();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(store.get(T).teach).toEqual(offer);
  });
});
