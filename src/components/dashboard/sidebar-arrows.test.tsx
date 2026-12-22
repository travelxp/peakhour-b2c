// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
vi.mock("next/link", () => ({ default: ({ href, children, prefetch, onClick, ...r }: { href: string; prefetch?: boolean; onClick?: () => void; children: React.ReactNode }) => <a href={href} data-prefetch={String(prefetch)} {...r} onClick={(e) => { e.preventDefault(); onClick?.(); }}>{children}</a> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/hooks/use-needs-you", () => ({ useNeedsYou: () => ({ total: 8, status: "ok", byPillar: { content: [1, 2, 3], growth: [], studio: [] }, needsOkCount: 3, contentWaiting: 3, alsoWaiting: { inbox: 0, leads: 0, comments: 5, googleReviews: null }, refetch() {} }) }));
vi.mock("@/hooks/use-support-summary", () => ({ useSupportSummary: () => ({ data: { open: 0, waitingOnYou: 0 } }) }));
vi.mock("@/hooks/use-growth-setup", () => ({ useGrowthSetupLeft: () => 2 }));
vi.mock("@/hooks/use-jobs", () => ({ useRunningJobCount: () => 0 }));
vi.mock("@/hooks/use-connected-providers", () => ({ useConnectedProviders: () => ({ providers: undefined, isLoading: true, error: false }) }));
vi.mock("@/components/dashboard/locked-nav-item", () => ({ LockedNavItem: () => <li /> }));

const { SidebarProvider } = await import("@/components/ui/sidebar");
const { SidebarNav } = await import("./sidebar-nav");
const { navGroupsFor } = await import("@/lib/dashboard-nav");
const groups = navGroupsFor("present");

let box: HTMLDivElement;
let root: Root;
const at = (pathname: string) => act(() => root.render(<SidebarProvider><SidebarNav groups={groups} pathname={pathname} features={[]} intentProps={() => ({}) as never} /></SidebarProvider>));
const arrow = (l: string) => box.querySelector<HTMLButtonElement>(`button[aria-label="${l} pages"]`)!;
const click = (el: Element) => act(() => (el as HTMLElement).click());
const isOpen = (l: string) => arrow(l).getAttribute("aria-expanded") === "true";
beforeEach(() => { box = document.createElement("div"); document.body.appendChild(box); root = createRoot(box); });
afterEach(() => { act(() => root.unmount()); box.remove(); });

describe("the sidebar arrows", () => {
  it("show a pillar's pages without leaving the page, and keep them open on the next page", () => {
    at("/dashboard/overview");
    expect(box.textContent).toContain("waiting in Content");
    click(arrow("Content"));
    expect(isOpen("Content")).toBe(true);
    expect(document.getElementById(arrow("Content").getAttribute("aria-controls")!)!.textContent).toContain("Calendar");
    // The pages carry the counts now, so the pillar does not repeat them.
    expect(box.textContent).not.toContain("waiting in Content");
    at("/dashboard/growth");
    expect(isOpen("Content")).toBe(true);
    expect(isOpen("Growth")).toBe(true);
    click(arrow("Content"));
    expect(isOpen("Content")).toBe(false);
  });

  it("close the pillar you are in, which shows its count again, and reopen it by its name or on return", () => {
    at("/dashboard/content");
    click(arrow("Content"));
    expect(isOpen("Content")).toBe(false);
    expect(box.textContent).toContain("waiting in Content");
    click(box.querySelector('a[href="/dashboard/content"]')!);
    expect(isOpen("Content")).toBe(true);
    click(arrow("Content"));
    at("/dashboard/growth");
    expect(isOpen("Content")).toBe(false);
    at("/dashboard/content/calendar");
    expect(isOpen("Content")).toBe(true);
  });
});
