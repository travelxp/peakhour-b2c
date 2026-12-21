import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ left: {} as Record<string, unknown>, asked: [] as number[] }));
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
vi.mock("@/hooks/use-commerce-console", () => ({ useLeftToConfirm: (days: number) => ((h.asked.push(days), h.left)), useAnswerChat: () => mutation, useSetChatAside: () => mutation }));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { UnansweredTab, PLAN_IDEAS_LINE } = await import("./knowledge-base");

const chat = (threadId: string, question: string | null, state = "open", requestId: string | null = null) => ({ threadId, askedAt: "2026-12-10T10:00:00Z", question, requestId, state });
const view = (items: ReturnType<typeof chat>[], total = items.length) => ({
  window: { days: 30, start: "2026-11-21T00:00:00Z", end: "2026-12-20T00:00:00Z" },
  total,
  toAnswer: items.filter((i) => i.state === "open").length,
  items,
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
    expect(out).toContain("2 still to answer.");
  });

  it("reads the same window the tile reads (30 days), and the line says it", () => {
    html();
    expect(h.asked).toEqual([30]);
    expect(html()).toContain("in the last 30 days");
  });

  it("a total larger than the list says how many are listed, never hiding the rest", () => {
    h.left = { isLoading: false, isError: false, data: view([chat("t1", "Q")], 130) };
    expect(html()).toContain("130 chats");
    expect(html()).toContain("The newest 1 are listed.");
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

  it("shows a loading state while it reads", () => {
    h.left = { isLoading: true, isError: false };
    const out = html();
    expect(out).not.toContain("Nothing is left to confirm");
    expect(out).not.toContain("Couldn");
  });
});
