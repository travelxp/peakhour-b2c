// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  tab: null as string | null,
  replace: vi.fn(),
  outcomesDays: [] as number[],
  leftDays: [] as number[],
  suggestions: { data: { suggestions: [{}, {}, {}] } } as Record<string, unknown>,
  left: { data: { total: 11, toAnswer: 2, items: [] } } as Record<string, unknown>,
  count: { data: 46 } as Record<string, unknown>,
  outcomes: {} as Record<string, unknown>,
}));
const fig = (value: number | null, over: Record<string, unknown> = {}) => ({ value, previous: 100, comparable: value, ...over });

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/commerce/assistant",
  useSearchParams: () => new URLSearchParams(h.tab ? `tab=${h.tab}` : ""),
  useRouter: () => ({ replace: h.replace }),
}));
// each lazily loaded part renders as a marker naming its module and export, so the page's choice of tab can be read
vi.mock("next/dynamic", () => ({
  default: (loader: () => unknown) => {
    const name = /m\.(\w+)/.exec(String(loader))?.[1] ?? "unknown";
    return () => <div data-stub={name} />;
  },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/assistant-preview", () => ({ CommerceAssistantPreview: () => <div data-stub="Preview" /> }));
vi.mock("@/hooks/use-commerce-console", () => ({
  useAssistantOutcomes: (days: number) => {
    h.outcomesDays.push(days);
    return h.outcomes;
  },
  useLeftToConfirm: (days: number) => ((h.leftDays.push(days)), h.left),
}));
vi.mock("@/hooks/use-kb-lists", () => ({ useKbSuggestions: () => h.suggestions, useKbEntryCount: () => h.count }));

const { AssistantPage } = await import("./assistant-page");

let host: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<AssistantPage />));
// the count sits in its own chip: read the label and the chip apart, as the screen shows them
const tabs = () => [...host.querySelectorAll("[data-slot='tabs-strip'] button, [data-slot='tabs-strip'] a")].map((e) => [...e.childNodes].map((n) => n.textContent?.trim()).filter(Boolean).join(" "));
const stubs = () => [...host.querySelectorAll("[data-stub]")].map((e) => e.getAttribute("data-stub"));

beforeEach(() => {
  h.tab = null;
  h.replace.mockClear();
  h.outcomesDays = [];
  h.leftDays = [];
  h.suggestions = { data: { suggestions: [{}, {}, {}] } };
  h.left = { data: { total: 11, toAnswer: 2, items: [] } };
  h.count = { data: 46 };
  h.outcomes = { isPending: false, isError: false, data: { answered: fig(212), handedToTeam: fig(18), leftToConfirm: fig(11), window: { days: 30 } } };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the Shopper assistant page", () => {
  it("has the five tabs, with the counts the design draws", () => {
    show();
    expect(tabs()).toEqual(["Try it", "Answers 3 to approve", "Left to confirm 11", "Knowledge base 46", "Where it's on"]);
  });

  it("reads the last 30 days and nothing else", () => {
    show();
    expect(new Set(h.outcomesDays)).toEqual(new Set([30]));
    expect(host.textContent).toContain("last 30 days");
    expect(host.textContent).not.toContain("the assistant reads 7 or 28 days");
  });

  it("Answered opens the chats, Left to confirm opens its own tab", () => {
    show();
    const hrefs = [...host.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/dashboard/inbox?tab=conversations&channel=storefront&status=open");
    expect(hrefs).toContain("/dashboard/commerce/assistant?tab=confirm");
  });

  it.each([
    [null, ["Preview", "PoliciesCard"]],
    ["try", ["Preview", "PoliciesCard"]],
    ["answers", ["AnswersTab"]],
    ["confirm", ["UnansweredTab"]],
    ["knowledge", ["KnowledgeBaseTab"]],
    ["where", ["AssistantWhereCard"]],
  ])("tab %s shows its own part and no other", (tab, parts) => {
    h.tab = tab;
    show();
    expect(stubs()).toEqual(parts);
  });

  it("an old ?tab=questions address moves to Left to confirm", () => {
    h.tab = "questions";
    show();
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/assistant?tab=confirm", { scroll: false });
  });

  it("an old ?tab=questions address draws Left to confirm as the open tab on the first render", () => {
    h.tab = "questions";
    act(() => root.render(<AssistantPage />));
    const on = host.querySelector("[data-slot='tabs-strip'] [aria-current='page'], [data-slot='tabs-strip'] [aria-selected='true']");
    expect(on?.textContent).toContain("Left to confirm");
    expect(stubs()).toEqual(["UnansweredTab"]);
  });

  it("the Left to confirm tab's number is the tile's number: one total", () => {
    show();
    // the tab and the tile are asked for the same window
    expect(h.leftDays.at(-1)).toBe(h.outcomesDays.at(-1));
    h.outcomes = { isPending: false, isError: false, data: { answered: fig(212), handedToTeam: fig(18), leftToConfirm: fig(11), window: { days: 30 } } };
    show();
    expect(tabs()).toContain("Left to confirm 11");
    expect(host.textContent).toContain("11");
  });

  it("a count that could not be read says so, and one not yet read says nothing", () => {
    h.left = { isError: true };
    h.count = {};
    h.suggestions = {};
    show();
    expect(tabs()).toEqual(["Try it", "Answers", "Left to confirm ?", "Knowledge base", "Where it's on"]);
  });

  it("a figure that could not be read is not a zero", () => {
    h.outcomes = { isPending: false, isError: true };
    show();
    expect(host.textContent).toContain("Couldn't read this");
  });
});
