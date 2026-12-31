// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { safeReturnTo } from "@/lib/safe-return-to";

/**
 * The signed-out panel's "Sign in" link. Bare /auth everywhere, as it always was, except a "Raise a ticket" link to Support (owner yes,
 * 2026-12-27): that one carries where the person was going, so sign-in ends on the ticket form.
 */
const h = vi.hoisted(() => ({ path: "/dashboard/support", search: "", signedIn: false, replace: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { replace: (...a: unknown[]) => h.replace(...a), push: vi.fn() };
  const cache = new Map<string, URLSearchParams>();
  return {
    usePathname: () => h.path,
    useRouter: () => router,
    useSearchParams: () => cache.get(h.search) ?? cache.set(h.search, new URLSearchParams(h.search)).get(h.search)!,
  };
});
vi.mock("next/link", () => ({ default: ({ href, children, prefetch: _p, ...r }: { href: string; children: React.ReactNode; prefetch?: boolean }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => {
  const refreshUser = async () => {};
  return { useAuth: () => ({ isLoading: false, isAuthenticated: h.signedIn, entitlements: null, business: null, refreshUser }) };
});
vi.mock("@/lib/auth", () => ({ verifyMagicLink: async () => ({ redirectTo: "/dashboard/overview" }) }));
// The signed-in shell's own widgets are not what this file is about.
const none = () => null;
const pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
vi.mock("@/components/dashboard/console-header", () => ({ ConsoleHeader: none }));
vi.mock("@/components/dashboard/sidebar-nav", () => ({ SidebarNav: none }));
vi.mock("@/components/dashboard/mobile-tab-bar", () => ({ MobileTabBar: none }));
vi.mock("@/components/molecules/command-menu", () => ({ CommandMenu: none }));
vi.mock("@/components/dashboard/trial-expiry-banner", () => ({ TrialExpiryBanner: none }));
vi.mock("@/components/dashboard/credits-cap-banner", () => ({ CreditCapBanner: none }));
vi.mock("@/providers/ask-context-provider", () => ({ AskContextProvider: pass }));
vi.mock("@/providers/business-zone-provider", () => ({ BusinessZoneProvider: pass, BusinessZoneBanner: none }));
vi.mock("@/components/ui/sidebar", () => ({ Sidebar: pass, SidebarProvider: pass, SidebarInset: pass, SidebarHeader: none, SidebarFooter: none, SidebarMenu: pass, SidebarMenuItem: pass, SidebarMenuButton: pass, SidebarRail: none }));
vi.mock("next/dynamic", () => ({ default: () => none }));
vi.mock("@/lib/growth-v2-rules-shell", () => ({ useGrowthV2RulesForShell: () => ({ data: undefined }) }));
vi.mock("@/hooks/use-nav-intent", () => ({ useNavIntent: () => () => ({}) }));
vi.mock("@/hooks/use-number-locale", () => ({ useNumberLocale: () => "en" }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

vi.mock("@/providers/session-providers", () => ({ SessionProviders: pass }));

const { default: DashboardLayout } = await import("./layout");
const { default: VerifyPage } = await import("../auth/verify/page");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const show = async (el: React.ReactElement) => {
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>));
  await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
};
const linkFor = async (path: string, search: string) => {
  h.path = path;
  h.search = search;
  await show(<DashboardLayout>page body</DashboardLayout>);
  const links = [...host.querySelectorAll("a")].filter((a) => a.textContent === "Sign in");
  expect(links).toHaveLength(1);
  return links[0]!.getAttribute("href")!;
};
const nextOf = (href: string) => new URL(href, "https://peakhour.ai").searchParams.get("next");

beforeEach(() => {
  h.signedIn = false;
  h.replace.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("signed out: every other page keeps the bare /auth", () => {
  it.each([
    ["/dashboard", ""],
    ["/dashboard/overview", "raise=bug&about=wp-erase"],
    ["/dashboard/support", ""],
    ["/dashboard/support", "tab=done&ticket=t1&about=wp-erase"],
    ["/dashboard/support/t1", "raise=bug"],
    ["/dashboard/commerce", "raise=bug"],
  ])("%s ?%s", async (path, search) => {
    expect(await linkFor(path, search)).toBe("/auth");
  });
});

describe("signed out on a ticket link", () => {
  it("carries raise and about, and nothing else", async () => {
    const href = await linkFor("/dashboard/support", "raise=bug&about=wp-erase&next=https://evil.test&ticket=t1&utm=x");
    expect(href.startsWith("/auth?next=")).toBe(true);
    expect(nextOf(href)).toBe("/dashboard/support?raise=bug&about=wp-erase");
  });

  it("carries raise alone when there is no about", async () => {
    expect(nextOf(await linkFor("/dashboard/support", "raise=question"))).toBe("/dashboard/support?raise=question");
  });

  it("a hostile value stays a value: the destination is still Support on this site", async () => {
    const next = nextOf(await linkFor("/dashboard/support", `raise=${encodeURIComponent("//evil.test")}&about=${encodeURIComponent("https://evil.test/x y\\")}`))!;
    expect(safeReturnTo(next)).toBe(next);
    const url = new URL(next, "https://peakhour.ai");
    expect([url.host, url.pathname]).toEqual(["peakhour.ai", "/dashboard/support"]);
  });

  it("the emailed link, opened in another tab, ends on it", async () => {
    const next = nextOf(await linkFor("/dashboard/support", "raise=bug&about=wp-erase"))!;
    await act(async () => root.unmount());
    root = createRoot(host);
    h.search = new URLSearchParams({ token: "t", uid: "u", next }).toString();
    await show(<VerifyPage />);
    expect(h.replace).toHaveBeenCalledWith("/dashboard/support?raise=bug&about=wp-erase");
  });
});

describe("signed in", () => {
  it("sees the page, with no sign-in panel", async () => {
    h.signedIn = true;
    h.path = "/dashboard/support";
    h.search = "raise=bug&about=wp-erase";
    await show(<DashboardLayout>page body</DashboardLayout>);
    expect(host.textContent).toContain("page body");
    expect(host.textContent).not.toContain("Please sign in to continue.");
    expect(h.replace).not.toHaveBeenCalled();
  });
});
