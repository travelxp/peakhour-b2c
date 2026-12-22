// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { installDomStubs, mount, click, byName, settle, type Mounted } from "./__tests__/dom";

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "admin" }], switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  }
  return { api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }, ApiError, API_BASE_URL: "https://api.test" };
});
vi.mock("@/hooks/use-credits", () => ({ useCreditsRateCard: () => ({ data: undefined, isPending: false, isError: true, fetchStatus: "idle" }) }));

await import("./ask-markdown");
const { MessageView, followupsOf, sourcesOf, messageText } = await import("./ask-message");

let m: Mounted;
beforeAll(installDomStubs);
afterEach(() => m?.unmount());

function msg(parts: unknown[], role: "assistant" | "user" = "assistant"): UIMessage {
  return { id: "m1", role, parts } as UIMessage;
}
const text = (t: string) => ({ type: "text", text: t });
const tool = (name: string, output: unknown, state = "output-available") => ({ type: `tool-${name}`, state, output });
const ANSWER = { label: "Read sales", data: {}, source: { label: "Sales results", href: "/dashboard/content/results" }, asOf: "2026-12-01", window: "1-30 Nov" };

const base = { isLast: true, busy: false };

describe("MessageView", () => {
  it("shows a user message as plain text, with no actions", async () => {
    m = await mount(<MessageView {...base} message={msg([text("**hi**")], "user")} onFeedback={vi.fn()} />);
    expect(m.container.textContent).toBe("**hi**");
    expect(byName("Copy answer")).toBeNull();
  });

  it("draws tool chips from the output label, with the done, error (also a read that never finished) and not-available states", async () => {
    m = await mount(
      <MessageView
        {...base}
        message={msg([
          tool("a", ANSWER),
          tool("b", undefined, "input-available"),
          tool("c_helper", undefined, "output-error"),
          tool("d", { label: "GA4", notAvailable: { reason: "GA4 is not connected", connectHref: "/dashboard/integrations" } }),
          text("done"),
        ])}
      />,
    );
    const chips = [...m.container.querySelectorAll('[data-slot="tool-chip"]')];
    expect(chips.map((c) => c.getAttribute("data-state"))).toEqual(["done", "error", "error", "na"]);
    expect(chips[0].textContent).toBe("Read sales");
    expect(chips[1].textContent).toBe("Could not read: b");
    expect(chips[2].textContent).toBe("Could not read: c helper");
    expect(chips[3].textContent).toBe("GA4: not available");
  });

  it("shows a read still waiting for its result as running only while the answer streams", async () => {
    m = await mount(<MessageView {...base} busy isLast message={msg([tool("b", undefined, "input-available")])} />);
    expect(m.container.querySelector('[data-slot="tool-chip"]')?.getAttribute("data-state")).toBe("running");
  });

  it("draws a designed notice for not-available with the reason and a Connect link", async () => {
    m = await mount(<MessageView {...base} message={msg([tool("d", { label: "GA4", notAvailable: { reason: "GA4 is not connected", connectHref: "/dashboard/integrations" } }), text("x")])} />);
    const n = m.container.querySelector('[data-slot="not-available"]')!;
    expect(n.textContent).toContain("GA4 is not connected");
    expect(n.querySelector("a")?.getAttribute("href")).toBe("/dashboard/integrations");
  });

  it("lists an Open link per distinct source, only once the answer has text", async () => {
    m = await mount(<MessageView {...base} message={msg([tool("a", ANSWER), tool("b", ANSWER), tool("c", { ...ANSWER, source: { label: "Search", href: "https://search.example/x" } })])} />);
    expect(m.container.querySelector('[data-slot="ask-sources"]')).toBeNull();
    m.unmount();
    m = await mount(<MessageView {...base} message={msg([tool("a", ANSWER), tool("b", ANSWER), tool("c", { ...ANSWER, source: { label: "Search", href: "https://search.example/x" } }), text("Answer")])} />);
    const links = [...m.container.querySelectorAll<HTMLAnchorElement>('[data-slot="ask-sources"] a')];
    expect(links.map((a) => a.textContent)).toEqual(["Open Sales results", "Open Search"]);
    expect(links[0].getAttribute("href")).toBe("/dashboard/content/results");
    expect(links[0].getAttribute("target")).toBeNull();
    expect(links[1].getAttribute("target")).toBe("_blank");
    expect(links[0].getAttribute("title")).toBe("1-30 Nov · as of 2026-12-01");
  });

  it("offers follow-up chips on the last finished answer only, and asks the chip's question", async () => {
    const onAsk = vi.fn();
    const parts = [tool("followups", { questions: ["Why?", "And Bengaluru?", "Compare", "Extra fourth"] }), text("Answer")];
    m = await mount(<MessageView {...base} message={msg(parts)} onAsk={onAsk} />);
    const chips = [...m.container.querySelectorAll('[data-slot="ask-followups"] button')];
    expect(chips.map((c) => c.textContent)).toEqual(["Why?", "And Bengaluru?", "Compare"]);
    expect(m.container.querySelector('[data-slot="tool-chip"]')).toBeNull();
    await click(chips[1]);
    expect(onAsk).toHaveBeenCalledWith("And Bengaluru?");
    m.unmount();
    m = await mount(<MessageView {...base} isLast={false} message={msg(parts)} onAsk={onAsk} />);
    expect(m.container.querySelector('[data-slot="ask-followups"]')).toBeNull();
    m.unmount();
    m = await mount(<MessageView {...base} busy message={msg(parts)} onAsk={onAsk} />);
    expect(m.container.querySelector('[data-slot="ask-followups"]')).toBeNull();
  });

  it("copies the answer's plain text", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: write } });
    m = await mount(<MessageView {...base} ordinal={2} message={msg([text("First"), text("Second")])} />);
    await click(byName("Copy answer 2"));
    expect(write).toHaveBeenCalledWith("First\n\nSecond");
    expect(byName("Copied answer 2")).not.toBeNull();
  });

  it("sends thumbs feedback and shows which is pressed", async () => {
    const onFeedback = vi.fn();
    m = await mount(<MessageView {...base} ordinal={3} feedback="down" message={msg([text("A")])} onFeedback={onFeedback} />);
    expect(byName("Bad answer 3")?.getAttribute("aria-pressed")).toBe("true");
    expect(byName("Good answer 3")?.getAttribute("aria-pressed")).toBe("false");
    await click(byName("Good answer 3"));
    expect(onFeedback).toHaveBeenCalledWith("m1", "up");
  });

  it("offers Regenerate on the last answer only", async () => {
    const onRetry = vi.fn();
    m = await mount(<MessageView {...base} message={msg([text("A")])} onRetry={onRetry} />);
    await click(byName("Regenerate answer"));
    expect(onRetry).toHaveBeenCalledOnce();
    m.unmount();
    m = await mount(<MessageView {...base} isLast={false} message={msg([text("A")])} onRetry={onRetry} />);
    expect(byName("Regenerate answer")).toBeNull();
  });

  it("hides the actions while the answer is still streaming, and says Stopped after a stop", async () => {
    m = await mount(<MessageView {...base} busy message={msg([text("part")])} />);
    expect(m.container.querySelector('[data-slot="ask-actions"]')).toBeNull();
    m.unmount();
    m = await mount(<MessageView {...base} stopped message={msg([text("part")])} />);
    expect(m.container.querySelector('[data-slot="stopped"]')?.textContent).toContain("Stopped");
  });

  it("renders markdown in the answer", async () => {
    m = await mount(<MessageView {...base} message={msg([text("**bold** and a [link](https://a.test)")])} />);
    await settle(50);
    expect(m.container.querySelector("strong")?.textContent).toBe("bold");
  });

  it("draws an action card with its verb; a card with a route off the allowlist is read-only", async () => {
    const good = { kind: "approve_decision", title: "Approve the Diwali plan", body: "Pauses it.", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "POST", minRole: "editor" } };
    m = await mount(<MessageView {...base} message={msg([{ ...tool("a", good), toolCallId: "c1" }, { ...tool("b", { ...good, title: "Evil", confirm: { ...good.confirm, route: "https://evil.test/x" } }), toolCallId: "c2" }, text("ok")])} />);
    const cards = m.container.querySelectorAll('[data-slot="action-card"]');
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector("button")?.textContent).toContain("Approve decision");
    expect(cards[1].querySelector("button")).toBeNull();
  });

  it("keys the n-th card of one tool output as <id>.<n>, so confirming the second never marks the first", async () => {
    const mk = (n: number) => ({ type: "action_card", kind: "approve_decision", title: `Card ${n}`, body: "", confirm: { route: `/v1/growth/v2/decisions/d${n}/approve`, method: "POST", minRole: "editor" } });
    const out = { label: "L", data: {}, cards: [mk(0), { junk: true }, mk(2)] };
    const parts = [{ ...tool("a", out), toolCallId: "c1" }, text("ok")];
    const onCardConfirmed = vi.fn();
    m = await mount(<MessageView {...base} message={msg(parts)} confirmedCards={new Set(["c1"])} onCardConfirmed={onCardConfirmed} />);
    const cards = m.container.querySelectorAll('[data-slot="action-card"]');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain("Done");
    expect(cards[1].querySelector("button")).not.toBeNull();
    await click(cards[1].querySelector("button"));
    expect(onCardConfirmed).toHaveBeenCalledWith("c1.2"); // the index in the api's own list, even though one entry before it was unreadable
  });

  it("shows Done for a card whose toolCallId is confirmed, and reports a new confirm with its toolCallId", async () => {
    const good = { kind: "approve_decision", title: "T", body: "", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "POST", minRole: "editor" } };
    const parts = [{ ...tool("a", good), toolCallId: "c1" }, text("ok")];
    m = await mount(<MessageView {...base} message={msg(parts)} confirmedCards={new Set(["c1"])} />);
    expect(m.container.querySelector('[data-slot="action-card"]')?.textContent).toContain("Done");
    expect(m.container.querySelector('[data-slot="action-card"] button')).toBeNull();
    m.unmount();
    const onCardConfirmed = vi.fn();
    m = await mount(<MessageView {...base} message={msg(parts)} confirmedCards={new Set()} onCardConfirmed={onCardConfirmed} />);
    await click(byName("Approve decision"));
    expect(onCardConfirmed).toHaveBeenCalledWith("c1");
  });
});

describe("pure readers", () => {
  it("collects sources, follow-ups and text", () => {
    const parts = [tool("a", ANSWER), tool("f", { questions: ["Q1", "Q1", "Q2"] }), tool("x", ANSWER, "input-available"), text("a"), { type: "reasoning", text: "no" }];
    expect(sourcesOf(parts as never)).toHaveLength(1);
    expect(followupsOf(parts as never)).toEqual(["Q1", "Q2"]);
    expect(messageText(msg(parts))).toBe("a");
  });
});
