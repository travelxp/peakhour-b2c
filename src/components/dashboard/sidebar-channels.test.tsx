// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** The sidebar's Channels group (Content > Channels): one collapsible group, only connected channels with their logos, and "+ Connect a channel". */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
vi.mock("next/link", () => ({ default: ({ href, children, prefetch, onClick, ...r }: { href: string; prefetch?: boolean; onClick?: () => void; children: React.ReactNode }) => <a href={href} data-prefetch={String(prefetch)} {...r} onClick={(e) => { e.preventDefault(); onClick?.(); }}>{children}</a> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/hooks/use-needs-you", () => ({ useNeedsYou: () => ({ total: 0, status: "ok", byPillar: {}, alsoWaiting: { inbox: 0, leads: 0, comments: 0, googleReviews: null }, refetch() {} }) }));
vi.mock("@/hooks/use-support-summary", () => ({ useSupportSummary: () => ({ data: { open: 0, waitingOnYou: 0 } }) }));
vi.mock("@/hooks/use-connected-providers", () => ({ useConnectedProviders: () => ({ providers: undefined, isLoading: true, error: false }) }));
vi.mock("@/hooks/use-jobs", () => ({ useRunningJobCount: () => 0 }));
vi.mock("@/components/dashboard/locked-nav-item", () => ({ LockedNavItem: () => <li /> }));

const { SidebarProvider } = await import("@/components/ui/sidebar");
const { SidebarNav } = await import("./sidebar-nav");
const { navGroupsFor } = await import("@/lib/dashboard-nav");
const groups = navGroupsFor("present");

let box: HTMLDivElement;
let root: Root;
const at = (pathname: string, connected?: string[]) =>
  act(() => root.render(<SidebarProvider><SidebarNav groups={groups} pathname={pathname} features={[]} intentProps={() => ({}) as never} connectedProviders={connected ? new Set(connected) : undefined} /></SidebarProvider>));
const group = () => [...box.querySelectorAll("button")].find((b) => b.textContent === "Channels")!;
const labels = () => [...(document.getElementById(group().getAttribute("aria-controls") ?? "")?.querySelectorAll("a") ?? [])].map((a) => a.textContent);
beforeEach(() => { box = document.createElement("div"); document.body.appendChild(box); root = createRoot(box); });
afterEach(() => { act(() => root.unmount()); box.remove(); });

describe("the Channels group", () => {
  it("lists only the connected channels, then '+ Connect a channel' to Connected accounts", () => {
    at("/dashboard/content", ["linkedin_content", "x"]);
    // the hidden logo name sits inside the link, so a name reads twice in textContent
    expect(labels().map((t) => (t ?? "").replace(/^(.+)\1$/, "$1"))).toEqual(["LinkedIn", "X", "+ Connect a channel"]);
    const add = [...box.querySelectorAll("a")].find((a) => a.textContent === "+ Connect a channel")!;
    expect(add.getAttribute("href")).toBe("/dashboard/integrations");
  });

  it("keeps the row of the channel page you are on, even when that channel is not connected", () => {
    at("/dashboard/content/instagram", ["linkedin_content"]);
    const inst = [...box.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/dashboard/content/instagram")!;
    expect(inst.getAttribute("aria-current")).toBe("page");
    expect(box.querySelector('a[href="/dashboard/content/x"]')).toBeNull();
  });

  it("lists no channel while the connections are unknown (loading or failed), and still offers to connect one", () => {
    at("/dashboard/content", undefined);
    expect(labels()).toEqual(["+ Connect a channel"]);
  });

  it("draws each channel's logo, hidden from a screen reader, so the link is read once by its name", () => {
    at("/dashboard/content", ["instagram"]);
    const a = [...box.querySelectorAll("a")].find((x) => x.getAttribute("href") === "/dashboard/content/instagram")!;
    // the logo loads after first paint (it carries the channel catalogue); until then a same-size hidden spacer holds its place
    const hidden = a.querySelector('[aria-hidden="true"]');
    expect(hidden).not.toBeNull();
    expect(hidden?.textContent).toBe("");
  });

  it("opens and closes with its own control, and lights the channel whose page you are on", () => {
    at("/dashboard/content/linkedin", ["linkedin_content"]);
    expect(group().getAttribute("aria-expanded")).toBe("true");
    const li = [...box.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/dashboard/content/linkedin")!;
    expect(li.getAttribute("aria-current")).toBe("page");
    act(() => group().click());
    expect(group().getAttribute("aria-expanded")).toBe("false");
    expect(box.querySelector('a[href="/dashboard/content/linkedin"]')).toBeNull();
    act(() => group().click());
    expect(group().getAttribute("aria-expanded")).toBe("true");
  });

  it("Connected accounts is never lit by the add entry", () => {
    at("/dashboard/integrations", ["x"]);
    expect([...box.querySelectorAll('a[aria-current="page"]')].map((a) => a.getAttribute("href"))).toEqual(["/dashboard/integrations"]);
  });
});
