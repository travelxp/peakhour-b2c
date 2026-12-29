// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** Which Make page opens: the person's choice from the api, the four-step links, and that a press on either link is saved and not bounced back. */

let advancedMake = false;
let hold = false;
let query = "";
const patches: unknown[] = [];
const replace = vi.fn();

vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<object>()),
  api: {
    get: async (p: string) => (hold && p === "/v1/creative/studio/availability" ? new Promise(() => {}) : p === "/v1/creative/studio/availability" ? { capabilities: { previews: "on" }, proTools: false, advancedMake, settings: {} } : {}),
    post: async () => ({}),
    patch: async (p: string, body?: unknown) => {
      patches.push([p, body]);
      return { settings: {}, proTools: false };
    },
  },
}));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false, user: { _id: "u1" }, org: { _id: "o1" }, business: { _id: "b1" }, orgs: [] }),
  useOptionalAuth: () => null,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query), usePathname: () => "/dashboard/studio", useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));
vi.mock("next/dynamic", () => ({ default: () => () => <div>simple page</div> }));
vi.mock("next/link", () => ({
  default: ({ children, onClick, href, ...rest }: { children: React.ReactNode; href: string; onClick?: () => void }) => (
    <a {...rest} href={href} onClick={(e) => (e.preventDefault(), onClick?.())}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/studio/batch-start", () => ({ BatchStartEntry: () => null, LatestBatchLink: () => null }));
let started: unknown[] = [];
vi.mock("@/components/studio/make-page", () => ({
  MakeHeaderActions: () => null,
  MakePage: (p: { startPlan: unknown }) => {
    started.push(p.startPlan);
    return <div>four steps</div>;
  },
}));

const { SimpleMakeRoute, AdvancedMakeRoute } = await import("./routes");

let root: Root;
let host: HTMLDivElement;
const tick = async () => {
  for (let i = 0; i < 10; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
let client: QueryClient;
let Route: () => React.ReactNode = SimpleMakeRoute;
const draw = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Route />
      </QueryClientProvider>,
    ),
  );
const mount = async (route: () => React.ReactNode = SimpleMakeRoute) => {
  Route = route;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await draw();
  await tick();
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  advancedMake = false;
  hold = false;
  query = "";
  patches.length = 0;
  replace.mockReset();
  started = [];
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("which Make page opens", () => {
  it("the simple page by default; a press on Advanced is saved and does not redirect under the link", async () => {
    await mount();
    expect(host.textContent).toContain("simple page");
    const link = [...host.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/dashboard/studio/advanced?from=simple")!;
    await act(async () => link.click());
    await tick();
    expect(patches).toEqual([["/v1/creative/settings", { advancedMake: true }]]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("goes to Advanced for a person who chose it, and never draws the simple page first", async () => {
    advancedMake = true;
    await mount();
    expect(replace).toHaveBeenCalledWith("/dashboard/studio/advanced");
    expect(host.textContent).not.toContain("simple page");
  });

  it("draws neither page until the choice is known", async () => {
    hold = true;
    await mount();
    expect(host.textContent).not.toContain("simple page");
    expect(replace).not.toHaveBeenCalled();
  });

  it("a four-step link keeps what it carried", async () => {
    query = "start=drive&media=m1";
    await mount();
    expect(replace).toHaveBeenCalledWith("/dashboard/studio/advanced?start=drive&media=m1");
  });

  it("★a return from connecting stays on the simple page, also once the address is cleared", async () => {
    advancedMake = true;
    query = "integration=connected&provider=facebook";
    await mount();
    expect(host.textContent).toContain("simple page");
    expect(replace).toHaveBeenCalledWith("/dashboard/studio", { scroll: false });
    query = "";
    await draw();
    await tick();
    expect(host.textContent).toContain("simple page");
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe("what Advanced is handed", () => {
  it("★is used once: a reload opens without it", async () => {
    window.sessionStorage.setItem("studio.easy.handoff", JSON.stringify({ businessId: "b1", plan: { title: "T" }, creativeId: "c1" }));
    query = "from=simple";
    await mount(AdvancedMakeRoute);
    expect(started.at(-1)).toEqual({ plan: { title: "T" }, creativeId: "c1" });
    await act(async () => root.unmount());
    host.remove();
    started = [];
    await mount(AdvancedMakeRoute);
    expect(started.at(-1)).toBeNull();
  });
});
