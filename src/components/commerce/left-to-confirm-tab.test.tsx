import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ left: {} as Record<string, unknown>, asked: [] as number[], pages: {} as Record<number, Record<string, unknown>> }));
const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };
vi.mock("@/hooks/use-knowledge-base", () => ({
  useAnswerKbRequest: () => mutation,
  useApproveSuggestion: () => mutation,
  useCreateKbEntry: () => mutation,
  useDismissKbRequest: () => mutation,
  useDismissSuggestion: () => mutation,
  useFindingAction: () => mutation,
  useKbEntries: () => ({}),
  useKbEntryAction: () => mutation,
  useKbFindings: () => ({}),
  useKbSuggestions: () => ({}),
  useSaveSuggestion: () => mutation,
  useUpdateKbEntry: () => mutation,
}));
vi.mock("@/hooks/use-commerce-console", () => ({ useLeftToConfirm: (days: number, offset = 0) => ((h.asked.push(days), offset > 0 ? h.pages[offset] ?? { isLoading: true } : h.left)), useAnswerChat: () => mutation, useSetChatAside: () => mutation }));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { UnansweredTab, PLAN_IDEAS_LINE } = await import("./knowledge-base");

const chat = (threadId: string, question: string | null, state = "open", requestId: string | null = null, alsoAsked = 0) => ({ threadId, askedAt: "2026-12-10T10:00:00Z", question, requestId, state, alsoAsked });
const view = (items: ReturnType<typeof chat>[], total = items.length) => ({
  window: { days: 30, start: "2026-11-21T00:00:00Z", end: "2026-12-20T00:00:00Z" },
  total,
  toAnswer: items.filter((i) => i.state === "open").length,
  items,
  page: { offset: 0, limit: 100, hasMore: false },
  stillOpen: { total: 0, items: [] as Array<{ requestId: string; question: string; timesAsked: number; lastAskedAt: string | null }> },
  openTotal: items.filter((i) => i.state === "open").length,
});
const html = () => renderToStaticMarkup(<UnansweredTab />);


beforeEach(() => {
  h.asked = [];
  h.left = { isLoading: false, isError: false, data: view([chat("t1", "Do you ship outside India?", "open", "r1"), chat("t2", "Is the cardamom organic?"), chat("t3", "Old one", "answered", "r3"), chat("t4", "Skip me", "set_aside", "r4")]) };
});

describe("Left to confirm", () => {
  it("lists the tile's chats: each still to answer has Add an answer and Not now, the rest are marked and kept", () => {
    const out = html();
    expect(out).toContain("Do you ship outside India?");
    expect(out).toContain("Is the cardamom organic?");
    // the tile still counts an answered or set-aside chat, so it stays in the list
    expect(out).toContain("Old one");
    expect(out).toContain("Answered. Your assistant uses it from now on.");
    expect(out).toContain("Skip me");
    expect(out).toContain("Set aside for now.");
    expect((out.match(/Add an answer<\/button>/g) ?? []).length).toBe(2);
    expect((out.match(/Not now<\/button>/g) ?? []).length).toBe(2);
  });

  it("says the tile's count: the total of the one list, and how many are still to answer", () => {
    const out = html();
    expect(out).toContain("4 chats in the last 30 days where the assistant told the shopper it would check.");
    expect(out).toContain("2 are still to answer.");
  });

  it("reads the same window the tile reads (30 days), and the line says it", () => {
    html();
    expect([...new Set(h.asked)]).toEqual([30]);
    expect(html()).toContain("in the last 30 days");
  });

  it("always says how many are still to answer, in the singular too (never \"1 are\")", () => {
    h.left = { isLoading: false, isError: false, data: view([chat("t1", "Q"), chat("t2", "Done", "answered")]) };
    expect(html()).toContain("1 is still to answer.");
    expect(html()).not.toContain("1 are");
    h.left = { isLoading: false, isError: false, data: view([chat("t1", "Done", "answered")]) };
    expect(html()).toContain("None are still to answer.");
  });

  it("a total larger than the list offers the rest (Show more), and says how many are still to answer across all of it", () => {
    const d = { ...view([chat("t1", "Q")], 130), toAnswer: 90, page: { offset: 0, limit: 100, hasMore: true } };
    h.left = { isLoading: false, isError: false, data: d };
    const out = html();
    expect(out).toContain("130 chats");
    expect(out).toContain("90 are still to answer.");
    expect(out).toContain("Show more</button>");
    expect(out).not.toContain("The newest");
  });

  it("a chat whose lines hold no question is still listed", () => {
    h.left = { isLoading: false, isError: false, data: view([chat("t1", null)]) };
    expect(html()).toContain("A question the assistant said it would check");
  });

  it("points repeated questions at Content \u203a Plan, with a link", () => {
    const out = html();
    expect(out).toContain(PLAN_IDEAS_LINE);
    expect(out).toContain('href="/dashboard/content/plan"');
  });

  it("says plainly that nothing is left (a total of zero), and still names the Plan line", () => {
    h.left = { isLoading: false, isError: false, data: view([]) };
    const out = html();
    expect(out).toContain("Nothing is left to confirm");
    expect(out).toContain('href="/dashboard/content/plan"');
  });

  it("a read that failed is an error with a retry, never the empty sentence", () => {
    h.left = { isLoading: false, isError: true, refetch: vi.fn() };
    const out = html();
    expect(out).toContain("Couldn&#x27;t load the questions left to confirm");
    expect(out).toContain("Try again");
    expect(out).not.toContain("Nothing is left to confirm");
  });

  it("lists the requests still open from earlier below the list, each with Add an answer and Not now, and says so", () => {
    const d = view([chat("t1", "In the window")]);
    d.stillOpen = { total: 2, items: [{ requestId: "r9", question: "Do you gift wrap?", timesAsked: 3, lastAskedAt: null }, { requestId: "r8", question: "Is the tea decaf?", timesAsked: 1, lastAskedAt: null }] };
    h.left = { isLoading: false, isError: false, data: d };
    const out = html();
    expect(out).toContain("Still open from earlier");
    expect(out).toContain("Do you gift wrap?");
    expect(out).toContain("Is the tea decaf?");
    expect(out).toContain("2 questions shoppers asked earlier (or on another channel) are still open.");
    // the window's chat and the two earlier ones: three questions, each can be answered or set aside
    expect((out.match(/Add an answer<\/button>/g) ?? []).length).toBe(3);
    expect((out.match(/Not now<\/button>/g) ?? []).length).toBe(3);
  });

  it("an empty window with a request still open is not \"nothing left\": the earlier request is reachable", () => {
    const d = view([]);
    d.stillOpen = { total: 1, items: [{ requestId: "r9", question: "Do you gift wrap?", timesAsked: 3, lastAskedAt: null }] };
    h.left = { isLoading: false, isError: false, data: d };
    const out = html();
    expect(out).not.toContain("Nothing is left to confirm");
    expect(out).toContain("Do you gift wrap?");
  });

  it("a chat others also asked says Not now sets only this chat aside", () => {
    h.left = { isLoading: false, isError: false, data: view([chat("t1", "Shared", "open", "r1", 2)]) };
    expect(html()).toContain("2 other chats asked this too. &quot;Not now&quot; sets only this chat aside; the question stays open until every chat that asked it is set aside.");
  });

  it("shows a loading state while it reads", () => {
    h.left = { isLoading: true, isError: false };
    const out = html();
    expect(out).not.toContain("Nothing is left to confirm");
    expect(out).not.toContain("Couldn");
  });
});
