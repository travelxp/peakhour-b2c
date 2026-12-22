import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
const needs = { total: 17 as number | null, needsOkCount: 3, contentWaiting: 3, status: "ok" as "ok" | "error" | "loading", byPillar: { content: [1, 2, 3], growth: [1, 2], studio: [] } as Record<string, unknown[]>, alsoWaiting: { inbox: 4, leads: 1, comments: 5, googleReviews: null }, refetch: () => {} };
vi.mock("@/hooks/use-needs-you", () => ({ useNeedsYou: () => needs }));
vi.mock("@/hooks/use-do-next", () => ({ useDoNext: () => ({ total: needs.total, status: needs.status, jobs: [], failed: [], refetch: () => {} }) }));
const support = { open: 0, waitingOnYou: 0 };
vi.mock("@/hooks/use-support-summary", () => ({ useSupportSummary: () => ({ data: support }) }));
vi.mock("@/hooks/use-growth-setup", () => ({ useGrowthSetupLeft: () => 2 }));
vi.mock("@/hooks/use-jobs", () => ({ useRunningJobCount: () => 0 }));
vi.mock("@/hooks/use-connected-providers", () => ({ useConnectedProviders: () => ({ providers: undefined, isLoading: true, error: false }) }));
vi.mock("@/components/dashboard/locked-nav-item", () => ({ LockedNavItem: ({ label }: { label: string }) => <li>locked:{label}</li> }));
vi.mock("@/components/dashboard/balance-chip", () => ({ BalanceChip: () => <span data-href="/dashboard/peaks">balance</span> }));
vi.mock("@/components/dashboard/workspace-switcher", () => ({ WorkspaceSwitcher: () => <span>switcher</span> }));
vi.mock("@/components/dashboard/user-avatar", () => ({ UserAvatar: () => <span>avatar</span> }));
vi.mock("@/hooks/use-dashboard-org", () => ({ useDashboardOrg: () => ({ data: undefined }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { name: "A", email: "a@x.y" }, org: { name: "Org" }, logout: () => {}, entitlements: {}, business: null }) }));

const { SidebarProvider } = await import("@/components/ui/sidebar");
const { SidebarNav } = await import("./sidebar-nav");
const { ConsoleHeader, NeedsYouPill } = await import("./console-header");
const { navGroupsFor } = await import("@/lib/dashboard-nav");

const intent = () => ({ onMouseEnter() {}, onFocus() {}, onTouchStart() {}, onMouseLeave() {}, onBlur() {} });
const nav = (pathname: string, features: string[] = ["studio.nav", "commerce.nav", "presence.nav"]) =>
  renderToStaticMarkup(
    <SidebarProvider>
      <SidebarNav groups={navGroupsFor("present")} pathname={pathname} features={features} intentProps={intent} />
    </SidebarProvider>,
  );

describe("the sidebar", () => {
  it("shows the four group labels and every pillar", () => {
    const html = nav("/dashboard/overview");
    for (const g of ["Today", "Grow", "Store", "Account"]) expect(html).toContain(g);
    for (const l of ["Home", "Inbox", "Leads", "Content", "Studio", "Growth", "Commerce", "Presence", "Website", "Activity", "Connected accounts", "Drive", "Peaks", "Support", "Settings"]) expect(html).toContain(`<span>${l}</span>`);
  });

  it("marks every pillar that has pages inside with an arrow, open on the active one, and no other", () => {
    const html = nav("/dashboard/growth");
    for (const l of ["Inbox", "Content", "Studio", "Commerce", "Settings"]) expect(html).toMatch(new RegExp(`<button[^>]*aria-expanded="false"[^>]*aria-label="${l} pages"`));
    expect(html).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-label="Growth pages"/);
    for (const l of ["Home", "Drive", "Peaks", "Activity"]) expect(html).not.toContain(`aria-label="${l} pages"`);
  });

  it("shows sub-items for the active pillar only", () => {
    const html = nav("/dashboard/content/needs-ok");
    expect(html).toContain("Needs your OK");
    expect(html).toContain("Comments");
    expect(html).not.toContain("Conversations");
    expect(html).not.toContain("Product reviews");
  });

  it("the collapsed Presence pillar carries the waiting change count; unreadable says so with a ?, and a floor reads N+", () => {
    const keep = { byPillar: needs.byPillar, presenceReadable: (needs as { presenceReadable?: boolean }).presenceReadable };
    try {
      needs.byPillar = { ...needs.byPillar, presence: [{ id: "presence:changes", count: 4 }] };
      expect(nav("/dashboard/overview")).toContain("4 changes to your listing are waiting for your approval");
      needs.byPillar = { ...needs.byPillar, presence: [{ id: "presence:changes", count: 1000, atLeast: true }] };
      expect(nav("/dashboard/overview")).toContain("At least 1000 changes to your listing are waiting for your approval");
      (needs as { presenceReadable?: boolean }).presenceReadable = false;
      const html = nav("/dashboard/overview");
      expect(html).toContain("could not be read just now");
      expect(html).toMatch(/>\?<\/span>/);
    } finally {
      needs.byPillar = keep.byPillar;
      (needs as { presenceReadable?: boolean }).presenceReadable = keep.presenceReadable;
    }
  });

  it("hides the pillar's own count while it is active, and shows the others", () => {
    const inContent = nav("/dashboard/content");
    // Content (3 drafts + 5 comments = 8) is hidden on Content; its sub-items carry 3 and 5; Inbox shows 4.
    expect(inContent).not.toContain("waiting in Content");
    expect(inContent).toContain("3 drafts are waiting for your OK");
    expect(inContent).toContain("5 unread X mentions are waiting for a reply");
    // the visible badge carries the official X logo (never a typed letter), so it never reads as every channel's comments
    // (the logo loads after first paint, so the server draw has the count alone in its own badge: never a typed "X")
    expect(inContent).not.toMatch(/>X (<!-- -->)?5</);
    expect(inContent).toMatch(/border bg-background text-foreground">5<\/span><span class="sr-only">5 unread X mentions/);
    expect(inContent).toContain("4 conversations are waiting on you");
    const onHome = nav("/dashboard/overview");
    expect(onHome).toContain("8 things waiting in Content");
  });

  it("lists Support in the Account group after Peaks, with no ticket entry left under Settings", () => {
    const html = nav("/dashboard/settings");
    expect(html.indexOf("<span>Peaks</span>")).toBeLessThan(html.indexOf("<span>Support</span>"));
    expect(html.indexOf("<span>Support</span>")).toBeLessThan(html.indexOf("<span>Settings</span>"));
    expect(html).not.toContain("Support tickets");
  });

  it("puts a dot, with words for a screen reader, on Support only while Peakhour has asked something", () => {
    expect(nav("/dashboard/overview")).not.toContain("Peakhour asked you something");
    support.waitingOnYou = 1;
    const one = nav("/dashboard/overview");
    expect(one).toContain("Peakhour asked you something on a ticket: open Support to answer");
    support.waitingOnYou = 2;
    expect(nav("/dashboard/overview")).toContain("on 2 tickets");
    support.waitingOnYou = 0;
  });

  it("keeps the gates: Studio hidden, Commerce locked", () => {
    const html = nav("/dashboard/overview", []);
    expect(html).not.toContain("<span>Studio</span>");
    expect(html).toContain("locked:Commerce");
    expect(html).toContain("locked:Presence");
  });

  it("marks the current page", () => {
    expect(nav("/dashboard/growth/decisions")).toContain('aria-current="page"');
  });
});

describe("the header", () => {
  it("always shows Needs you, with 0 and with ?", () => {
    needs.total = 0;
    expect(renderToStaticMarkup(<NeedsYouPill />)).toContain("Needs you · 0");
    needs.total = null;
    needs.status = "error";
    const html = renderToStaticMarkup(<NeedsYouPill />);
    expect(html).toContain("Needs you · ?");
    expect(html).toContain("could not be read");
    needs.total = 17;
    needs.status = "ok";
    expect(renderToStaticMarkup(<NeedsYouPill />)).toContain("Needs you · 17");
  });

  it("holds the crumb, Ask, Needs you, the balance, the switcher and the account chip, with Needs you and the balance on phones too", () => {
    const html = renderToStaticMarkup(
      <SidebarProvider>
        <ConsoleHeader crumb={["Content", "Needs your OK"]} />
      </SidebarProvider>,
    );
    expect(html).toContain("Needs your OK");
    expect(html).toContain("Ask or go to…");
    expect(html).toContain("switcher");
    expect(html).toContain("avatar");
    // The phone bar (md:hidden) carries Ask, Needs you and the balance.
    const bar = html.slice(html.indexOf('data-slot="mobile-bar"'));
    expect(bar).toContain("Ask Peakhour or go to a page");
    expect(bar).toContain("Needs you: 17 things are waiting on you");
    expect(bar).toContain("balance");
  });

  it("has a Help button next to Ask on every page: icon and word from md up, the icon alone on phones", () => {
    const html = renderToStaticMarkup(
      <SidebarProvider>
        <ConsoleHeader crumb={["Home"]} />
      </SidebarProvider>,
    );
    const label = 'aria-label="Help: raise a ticket or ask"';
    expect(html.split(label)).toHaveLength(3);
    const bar = html.slice(html.indexOf('data-slot="mobile-bar"'));
    const barButton = bar.slice(bar.indexOf(label), bar.indexOf("</button>", bar.indexOf(label)));
    expect(barButton).not.toContain(">Help<");
    const top = html.slice(0, html.indexOf('data-slot="mobile-bar"'));
    expect(top).toContain("<span>Help</span>");
  });

  it("no longer offers Send feedback in the account menu", () => {
    expect(readFileSync(join(__dirname, "console-header.tsx"), "utf8")).not.toMatch(/Send feedback/);
  });
});
