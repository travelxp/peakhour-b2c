// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomStubs, mount, type Mounted } from "./__tests__/dom";
import { act } from "react";

const h = vi.hoisted(() => ({ sendMessage: vi.fn() }));
vi.mock("@/hooks/use-ask", () => ({ useAsk: () => ({ messages: [], status: "ready", error: undefined, sendMessage: h.sendMessage, stop: vi.fn(), regenerate: vi.fn() }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/growth/campaigns/new/plan" }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCost: () => null }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: "admin" }], business: { _id: "b1" }, switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(), get: vi.fn(async (url: string) => (url.includes("/examples") ? { area: null, questions: [], reads: [] } : { labels: {} })) }, API_BASE_URL: "x", getCsrfToken: async () => "t", ApiError: class extends Error {} }));

await import("./ask-markdown");
const { AskConversation } = await import("./ask-conversation");
const { createAgent } = await import("@ui-sdk/react/agent");
const { planAgentAllow } = await import("@/lib/agent-allow");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => h.sendMessage.mockReset());
afterEach(() => m?.unmount());

describe("the Ask panel, to an agent", () => {
  it("Send is a step that needs a person: refused until they approve, then it runs", async () => {
    let approve = false;
    const asked: string[] = [];
    const agent = createAgent({ allow: planAgentAllow((sentence) => { asked.push(sentence); return approve; }) });
    m = await mount(<AskConversation threadId="t1" autoFocus={false} />);
    const typed = await agent.act({ steps: [{ ref: "Ask Peakhour", action: "setValue", args: ["Set the budget to 30000"] }] });
    expect(typed.ok, typed.error?.message).toBe(true);

    const send = { steps: [{ ref: "Send message", action: "press" }] };
    expect((await agent.act(send)).ok).toBe(false);
    expect(h.sendMessage).not.toHaveBeenCalled();
    expect(asked).toEqual(["Sends your question to Ask Peakhour, which uses Peaks"]);

    approve = true;
    const ok = await act(async () => agent.act(send));
    expect(ok.ok, ok.error?.message).toBe(true);
    expect(h.sendMessage).toHaveBeenCalledTimes(1);
    expect(h.sendMessage.mock.calls[0]![0]).toEqual({ text: "Set the budget to 30000" });
  });

  it("with no one to ask, the same press is refused", async () => {
    const agent = createAgent({ allow: planAgentAllow() });
    m = await mount(<AskConversation threadId="t1" autoFocus={false} />);
    await agent.act({ steps: [{ ref: "Ask Peakhour", action: "setValue", args: ["hello"] }] });
    expect((await agent.act({ steps: [{ ref: "Send message", action: "press" }] })).ok).toBe(false);
    expect(h.sendMessage).not.toHaveBeenCalled();
  });
});
