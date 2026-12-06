// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { installDomStubs, mount, type Mounted } from "./__tests__/dom";

const h = vi.hoisted(() => ({ renders: new Map<string, number>() }));
vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => {
    h.renders.set(children, (h.renders.get(children) ?? 0) + 1);
    return <p>{children}</p>;
  },
}));
vi.mock("remark-gfm", () => ({ default: () => undefined }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [], business: { _id: "b1" }, switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(), get: vi.fn() }, API_BASE_URL: "x", ApiError: class extends Error {} }));
vi.mock("@/hooks/use-credits", () => ({ useCreditsRateCard: () => ({ data: undefined, isPending: false, isError: true, fetchStatus: "idle" }) }));

await import("./ask-markdown");
const { MessageView } = await import("./ask-message");

let m: Mounted;
beforeAll(installDomStubs);
afterEach(() => m?.unmount());

const ai = (id: string, t: string) => ({ id, role: "assistant", parts: [{ type: "text", text: t }] }) as UIMessage;

describe("streaming", () => {
  it("draws an earlier answer's markdown once while the last answer grows token by token", async () => {
    const onFeedback = vi.fn();
    const onRetry = vi.fn();
    const onAsk = vi.fn();
    const old = ai("a1", "old settled answer");
    const list = (last: string) => (
      <>
        <MessageView message={old} isLast={false} busy={false} ordinal={1} onFeedback={onFeedback} onRetry={onRetry} onAsk={onAsk} />
        <MessageView message={ai("a2", last)} isLast busy ordinal={2} onFeedback={onFeedback} onRetry={onRetry} onAsk={onAsk} />
      </>
    );
    m = await mount(list("n"));
    for (const t of ["ne", "new", "new ans", "new answer"]) await m.rerender(list(t));
    expect(h.renders.get("old settled answer")).toBe(1);
    expect(h.renders.get("new answer")).toBe(1);
    expect(h.renders.size).toBe(6);
  });
});
