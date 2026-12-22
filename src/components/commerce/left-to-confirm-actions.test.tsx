// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ aside: vi.fn(), answer: vi.fn() }));
vi.mock("@/hooks/use-knowledge-base", () => ({
  useAnswerKbRequest: () => ({ mutate: vi.fn(), isPending: false }),
  useApproveSuggestion: () => ({}),
  useCreateKbEntry: () => ({}),
  useDismissKbRequest: () => ({ mutate: vi.fn(), isPending: false }),
  useDismissSuggestion: () => ({}),
  useFindingAction: () => ({}),
  useKbEntries: () => ({}),
  useKbEntryAction: () => ({}),
  useKbFindings: () => ({}),
  useKbSuggestions: () => ({}),
  useSaveSuggestion: () => ({}),
  useUpdateKbEntry: () => ({}),
}));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({}) }));
vi.mock("@/hooks/use-commerce-console", () => ({
  useLeftToConfirm: () => ({
    isLoading: false,
    isError: false,
    data: { window: { days: 30 }, total: 2, toAnswer: 2, items: [{ threadId: "t-with", askedAt: "2026-12-10T10:00:00Z", question: "Do you ship to Goa?", requestId: "r1", state: "open" }, { threadId: "t-none", askedAt: "2026-12-11T10:00:00Z", question: "Is it vegan?", requestId: null, state: "open" }] },
  }),
  useSetChatAside: () => ({ mutate: h.aside, isPending: false }),
  useAnswerChat: () => ({ mutate: h.answer, isPending: false }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { UnansweredTab } = await import("./knowledge-base");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.aside.mockClear();
  h.answer.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<UnansweredTab />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const buttons = (label: string) => [...host.querySelectorAll("button")].filter((b) => b.textContent?.trim() === label);
const typeInto = (ta: HTMLTextAreaElement, v: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    set.call(ta, v);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("Left to confirm actions are kept by the api, per chat", () => {
  it("Not now sets THAT chat aside through the api (it is not a local collapse)", () => {
    act(() => buttons("Not now")[1]!.click());
    expect(h.aside).toHaveBeenCalledTimes(1);
    expect(h.aside.mock.calls[0]![0]).toBe("t-none");
  });
  it("Add an answer sends the chat and the words, for a chat with a request and one without", () => {
    const areas = host.querySelectorAll("textarea");
    typeInto(areas[0] as HTMLTextAreaElement, "Yes, we ship to Goa.");
    act(() => buttons("Add an answer")[0]!.click());
    expect(h.answer.mock.calls[0]![0]).toEqual({ threadId: "t-with", content: "Yes, we ship to Goa." });
    typeInto(areas[1] as HTMLTextAreaElement, "It is vegan.");
    act(() => buttons("Add an answer")[1]!.click());
    expect(h.answer.mock.calls[1]![0]).toEqual({ threadId: "t-none", content: "It is vegan." });
  });
  it("an empty answer is refused before anything is sent", () => {
    act(() => buttons("Add an answer")[0]!.click());
    expect(h.answer).not.toHaveBeenCalled();
    expect(host.querySelector("[role='alert']")).not.toBeNull();
  });
});
