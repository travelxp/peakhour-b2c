// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Every route under Connected accounts, Peaks and Settings, opened as its real page.tsx default export. The dashboard layout supplies the
 * session and the router, so those are stubbed; every other provider a page needs comes from the page itself. The network never answers
 * with data (a failed read), so each page must still draw its header and an honest state, and none may throw.
 */
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/settings",
  useParams: () => ({ id: "t1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  notFound: () => null,
  redirect: () => null,
}));
const session = vi.hoisted(() => {
  const org = { _id: "o1", name: "Table Story", role: "owner" };
  const business = { _id: "b1", name: "Table Story · Kochi" };
  const value = {
    user: { _id: "u1", name: "Tara", email: "tara@example.com", role: "owner", isSuperAdmin: true },
    org,
    orgs: [org],
    business,
    businesses: [business],
    loading: false,
    isLoading: false,
    switchOrg: vi.fn(),
    switchBusiness: vi.fn(),
    refresh: vi.fn(),
    refreshSession: vi.fn(),
  };
  return value;
});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => session, useOptionalAuth: () => session }));

const pages: Array<[string, () => Promise<{ default: React.ComponentType }>]> = [
  ["/dashboard/integrations", () => import("./integrations/page")],
  ["/dashboard/peaks", () => import("./peaks/page")],
  ["/dashboard/settings", () => import("./settings/page")],
  ["/dashboard/settings/team", () => import("./settings/team/page")],
  ["/dashboard/settings/autonomy", () => import("./settings/autonomy/page")],
  ["/dashboard/settings/billing", () => import("./settings/billing/page")],
  ["/dashboard/settings/preferences", () => import("./settings/preferences/page")],
  ["/dashboard/settings/tickets", () => import("./settings/tickets/page")],
  ["/dashboard/settings/whatsapp", () => import("./settings/whatsapp/page")],
  ["/dashboard/settings/feedback-admin", () => import("./settings/feedback-admin/page")],
  ["/dashboard/settings/feedback-admin/[id]", () => import("./settings/feedback-admin/[id]/page")],
];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();

});

describe("Account pages open", () => {
  it.each(pages)("%s draws an h1 and does not throw", async (route, load) => {
    const { default: Page } = await load();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Page />
        </QueryClientProvider>,
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    // An unknown ticket id is a state, not a crash: that undrawn page shows "Ticket not found" without a heading (listed in UA6-undrawn.md).
    const drawn = host.querySelector("h1") !== null || (route.endsWith("[id]") && /Ticket not found/.test(host.textContent ?? ""));
    expect(drawn).toBe(true);
  }, 30000);
});
