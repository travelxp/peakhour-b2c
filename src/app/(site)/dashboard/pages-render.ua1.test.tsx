// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, type ReactElement } from "react";
import { AskContextProvider } from "@/providers/ask-context-provider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Opens every route of Today and Activity (Home, Ask, Inbox, Leads, Activity, Tasks and their redirects) with its real page.tsx default
 * export: an h1 and no throw. Stubbed: the network (a fetch that never answers, so every page shows its loading state), next/navigation,
 * next/dynamic and the auth the dashboard layout supplies. Anything a page supplies for itself is real.
 */
vi.mock("next/dynamic", () => ({ default: () => () => null }));
let query = "";
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  redirect: (to: string) => redirect(to),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
const org = { _id: "org1", name: "Table Story" };
const business = { _id: "biz1", name: "Table Story" };
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ org, business, user: { _id: "u1", name: "Tara", role: "owner" }, role: "owner", isLoading: false, memberships: [], orgs: [{ ...org, role: "owner" }], businesses: [business] }),
  useOptionalAuth: () => null,
}));

const base = "./";
const { default: Home } = await import(`${base}overview/page`);
const { default: Ask } = await import(`${base}ask/page`);
const { default: Inbox } = await import(`${base}inbox/page`);
const { default: InboxAsks } = await import(`${base}inbox/asks/page`);
const { default: InboxResults } = await import(`${base}inbox/results/page`);
const { default: Leads } = await import(`${base}leads/page`);
const { default: Companies } = await import(`${base}leads/companies/page`);
const { default: Activity } = await import(`${base}activity/page`);
const { default: Index } = await import(`${base}page`);
const { default: Tasks } = await import(`${base}tasks/page`);
const { default: Missing } = await import(`${base}[...missing]/page`);
const { default: Pages } = await import(`${base}pages/page`);
const { default: PageById } = await import(`${base}pages/[id]/page`);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  query = "";
  redirect.mockClear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function open(el: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}><AskContextProvider>{el}</AskContextProvider></QueryClientProvider>));
}

const sp = (o: Record<string, string> = {}) => Promise.resolve(o);

describe("Today and Activity pages open", () => {
  const pages: Array<[string, () => ReactElement | Promise<ReactElement>]> = [
    ["/dashboard/overview", () => <Home />],
    ["/dashboard/ask", () => <Ask />],
    ["/dashboard/inbox", () => Inbox({ searchParams: sp() })],
    ["/dashboard/inbox/asks", () => <InboxAsks />],
    ["/dashboard/inbox/results", () => <InboxResults />],
    ["/dashboard/leads", () => <Leads />],
    ["/dashboard/leads/companies", () => <Companies />],
    ["/dashboard/activity", () => <Activity />],
  ];
  it.each(pages)("%s renders an h1 and does not throw", async (_route, make) => {
    await open(await make());
    expect(host.querySelector("h1")?.textContent?.trim()).toBeTruthy();
  });

  it("Activity keeps the window picker in the header, next to the title", async () => {
    await open(<Activity />);
    const picker = host.querySelector('[role="group"][aria-label="Time window"]');
    expect(picker).not.toBeNull();
    // it sits beside the title, not down in the body
    const h1 = host.querySelector("h1")!;
    const running = [...host.querySelectorAll("h2")].find((h) => /what happened/i.test(h.textContent ?? ""))!;
    expect(h1.compareDocumentPosition(picker!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(picker!.compareDocumentPosition(running) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(running.closest("section")!.contains(picker)).toBe(false);
  });

  const redirects: Array<[string, () => Promise<unknown>, string]> = [
    ["/dashboard", async () => Index(), "/dashboard/overview"],
    ["/dashboard/tasks", () => Tasks({ searchParams: sp({ jobId: "j1" }) }), "/dashboard/activity?jobId=j1"],
    ["/dashboard/pages", () => Pages({ searchParams: sp() }), "/dashboard/website/pages"],
    ["/dashboard/pages/abc", () => PageById({ params: Promise.resolve({ id: "abc" }), searchParams: sp() }), "/dashboard/website/pages?item=abc"],
  ];
  it.each(redirects)("%s sends the visitor to its new home", async (_route, run, to) => {
    await expect(run()).rejects.toThrow(`NEXT_REDIRECT ${to}`);
  });

  it("an unknown dashboard address hands over to the dashboard not-found page", () => {
    expect(() => Missing()).toThrow("NEXT_NOT_FOUND");
  });
});
