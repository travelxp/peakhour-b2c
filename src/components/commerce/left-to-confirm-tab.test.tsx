import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ requests: {} as Record<string, unknown> }));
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
  useKbRequests: () => h.requests,
  useKbSuggestions: () => ({}),
  useSaveSuggestion: () => mutation,
  useUpdateKbEntry: () => mutation,
}));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { UnansweredTab, PLAN_IDEAS_LINE } = await import("./knowledge-base");

const request = (id: string, question: string, status = "open") => ({ id, question, timesAsked: 5, lastAskedAt: "2026-12-20T10:00:00Z", createdAt: "2026-12-01T10:00:00Z", status });
const html = () => renderToStaticMarkup(<UnansweredTab />);

beforeEach(() => {
  h.requests = { isLoading: false, isError: false, data: { requests: [request("r1", "Do you ship outside India?"), request("r2", "Is the cardamom organic?"), request("r3", "Old one", "answered")] } };
});

describe("Left to confirm", () => {
  it("lists the open questions with Add an answer and Not now, and not the answered one", () => {
    const out = html();
    expect(out).toContain("Do you ship outside India?");
    expect(out).toContain("Is the cardamom organic?");
    expect(out).not.toContain("Old one");
    expect(out).toContain("Add an answer");
    expect(out).toContain("Not now");
    expect(out).toContain("The assistant told these shoppers it would check");
  });

  it("points repeated questions at Content \u203a Plan, with a link", () => {
    const out = html();
    expect(out).toContain(PLAN_IDEAS_LINE);
    expect(out).toContain('href="/dashboard/content/plan"');
  });

  it("says plainly that nothing is left, and still names the Plan line", () => {
    h.requests = { isLoading: false, isError: false, data: { requests: [request("r3", "Old one", "answered")] } };
    const out = html();
    expect(out).toContain("Nothing is left to confirm");
    expect(out).toContain('href="/dashboard/content/plan"');
  });

  it("a read that failed is an error with a retry, never the empty sentence", () => {
    h.requests = { isLoading: false, isError: true, refetch: vi.fn() };
    const out = html();
    expect(out).toContain("Couldn&#x27;t load the questions left to confirm");
    expect(out).toContain("Try again");
    expect(out).not.toContain("Nothing is left to confirm");
  });

  it("shows a loading state while it reads", () => {
    h.requests = { isLoading: true, isError: false };
    const out = html();
    expect(out).not.toContain("Nothing is left to confirm");
    expect(out).not.toContain("Couldn");
  });
});
