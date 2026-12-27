// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { installDomStubs, mount, type Mounted } from "./__tests__/dom";

const h = vi.hoisted(() => ({
  renders: new Map<string, number>(),
  message: new Map<string, number>(),
  chat: { messages: [] as unknown[], status: "streaming", error: undefined as unknown },
  sendMessage: vi.fn(),
  stop: vi.fn(),
  regenerate: vi.fn(),
}));
vi.mock("@/hooks/use-ask", () => ({ useAsk: () => ({ ...h.chat, sendMessage: h.sendMessage, stop: h.stop, regenerate: h.regenerate }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/overview" }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCost: () => null }));
vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => {
    h.renders.set(children, (h.renders.get(children) ?? 0) + 1);
    return <p>{children}</p>;
  },
}));
// MessageView calls this once per render of an assistant message: it counts redraws of the message itself (the markdown below it is memoised by text anyway).
vi.mock("@/lib/presence-change-card", async (orig) => {
  const real = await orig<typeof import("@/lib/presence-change-card")>();
  return {
    ...real,
    uniqueCards: (outputs: unknown[]) => {
      const mark = (outputs[0] as { mark?: string } | undefined)?.mark;
      if (mark) h.message.set(mark, (h.message.get(mark) ?? 0) + 1);
      return real.uniqueCards(outputs);
    },
  };
});
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [], business: { _id: "b1" }, switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(), get: vi.fn(async () => ({ labels: {}, questions: [], reads: [] })) }, API_BASE_URL: "x", ApiError: class extends Error {} }));
vi.mock("@/hooks/use-credits", () => ({ useCreditsRateCard: () => ({ data: undefined, isPending: false, isError: true, fetchStatus: "idle" }) }));

await import("./ask-markdown");
const { AskConversation } = await import("./ask-conversation");

let m: Mounted;
beforeAll(installDomStubs);
afterEach(() => m?.unmount());

const ai = (id: string, t: string) =>
  ({ id, role: "assistant", parts: [{ type: "tool-propose_listing_change", state: "output-available", output: { mark: id } }, { type: "text", text: t }] }) as UIMessage;

describe("streaming", () => {
  it("draws an earlier answer's markdown once while the last answer grows token by token, through AskConversation", async () => {
    const old = ai("a1", "old settled answer");
    const draw = (last: string) => {
      h.chat = { messages: [old, ai("a2", last)], status: "streaming", error: undefined };
      return <AskConversation threadId="t1" autoFocus={false} />;
    };
    m = await mount(draw("n"));
    await vi.waitFor(() => expect(h.message.get("a1")).toBeGreaterThan(0)); // the cards load on demand
    await m.rerender(draw("n"));
    const settled = h.message.get("a1"); // after the labels and examples reads have landed
    for (const t of ["ne", "new", "new ans", "new answer"]) await m.rerender(draw(t));
    // A prop that changed on every render (an inline send, mark or labels object) would redraw the old answer each time.
    expect(h.renders.get("old settled answer")).toBe(1);
    expect(h.renders.get("new answer")).toBe(1);
    expect(h.renders.size).toBe(6);
    expect(h.message.get("a1")).toBe(settled);
  });
});
