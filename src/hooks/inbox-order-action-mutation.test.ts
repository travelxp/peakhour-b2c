import { describe, it, expect, vi, beforeEach } from "vitest";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { createComposerStore } from "@/lib/wa-inbox-reply";
import { appendToDraft } from "@/lib/inbox-order-actions";

/**
 * G1: a discount code that finishes AFTER the person opened another conversation. The customer panel unmounts on a switch, and react-query drops a callback
 * passed to `mutate()` once its component is gone, so the code would be made on the store and then lost. The hook gives the callback to the mutation's own
 * options instead. These tests run the real options through a real MutationObserver with NOBODY subscribed (the same as an unmounted panel).
 */
const h = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { post: h.post, get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));

const { orderActionMutationOptions } = await import("./use-wa-conversations");

const WA_A = `whatsapp:111:${"a".repeat(32)}`;
const WA_B = `whatsapp:111:${"b".repeat(32)}`;
const SF = `storefront:${"c".repeat(32)}`;
const reply = { summary: "Made a code", code: "PHABC234", text: "Here's your code: PHABC234 (10% off, until 21 Dec 2026).", endsAt: "2026-12-21T10:00:00.000Z" };

beforeEach(() => {
  h.post.mockReset();
  h.post.mockResolvedValue(reply);
});

function run<T>(thread: string, path: string, onKept?: (r: never) => void) {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, "invalidateQueries");
  const options = orderActionMutationOptions<unknown, T>(qc, "b1", thread, path, false, onKept as never);
  const observer = new MutationObserver(qc, options); // no subscribe(): nothing is listening, as when the panel has unmounted
  return { observer, spy };
}

describe("the code reaches the reply box of its own conversation", () => {
  it("the success callback runs with no panel mounted, and it is given the thread's reply to add", async () => {
    const store = createComposerStore();
    const { observer } = run<typeof reply>(WA_A, "customer/discount-code", (r: typeof reply) => {
      store.update(WA_A, (cur) => ({ text: appendToDraft(cur.text, r.text) }));
    });
    await observer.mutate({ kind: "percent", value: 10, days: 7, idempotencyKey: "key-00001" });
    expect(store.get(WA_A).text).toBe(reply.text);
    expect(store.get(WA_B).text).toBe(""); // the conversation the person moved to is untouched
  });

  it("a draft already in that box is kept and the code goes under it", async () => {
    const store = createComposerStore();
    store.update(WA_A, () => ({ text: "Hi Asha, sorry about the delay." }));
    const { observer } = run<typeof reply>(WA_A, "customer/discount-code", (r: typeof reply) => store.update(WA_A, (cur) => ({ text: appendToDraft(cur.text, r.text) })));
    await observer.mutate({ kind: "percent", value: 10, days: 7, idempotencyKey: "key-00002" });
    expect(store.get(WA_A).text).toBe(`Hi Asha, sorry about the delay.\n\n${reply.text}`);
  });

  it("nothing is added when Shopify refused: the callback does not run", async () => {
    h.post.mockRejectedValue(new Error("refused"));
    const kept = vi.fn();
    const { observer } = run(WA_A, "customer/discount-code", kept);
    await observer.mutate({ kind: "percent", value: 10, days: 7, idempotencyKey: "key-00003" }).catch(() => {});
    expect(kept).not.toHaveBeenCalled();
  });
});

describe("which mount an order action goes to", () => {
  it("a WhatsApp thread uses the WhatsApp conversations mount", async () => {
    const { observer } = run(WA_A, "orders/9001/cancel");
    await observer.mutate({ notifyCustomer: false, idempotencyKey: "key-00004" });
    expect(h.post.mock.calls[0]![0]).toBe(`/v1/meta/whatsapp/conversations/${encodeURIComponent(WA_A)}/orders/9001/cancel`);
  });
  it("a website chat uses its own mount, not the one behind the WhatsApp gate", async () => {
    const { observer } = run(SF, "customer/discount-code");
    await observer.mutate({ kind: "amount", value: 100, days: 7, idempotencyKey: "key-00005" });
    expect(h.post.mock.calls[0]![0]).toBe(`/v1/storefront-chats/${encodeURIComponent(SF)}/customer/discount-code`);
  });
  it("a finished action re-reads that thread's customer panel (when asked to)", async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const observer = new MutationObserver(qc, orderActionMutationOptions<unknown, unknown>(qc, "b1", SF, "orders/9001/cancel", true));
    await observer.mutate({ notifyCustomer: false, idempotencyKey: "key-00006" });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["inbox-customer", "b1", SF] });
  });
});
