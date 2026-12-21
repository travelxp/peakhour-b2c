// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [], entitlements: { features: [] } }) }));
vi.mock("@/lib/api/audiences", async (orig) => ({ ...(await orig<typeof import("@/lib/api/audiences")>()), audienceLibraryApi: { listSets: h.list, getSet: h.get } }));

const { WhoCard } = await import("./plan-sections");

const row = (id: string, name: string, status = "applied") => ({ id, name, status, channels: [] });
let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = undefined; host = undefined; });
async function mount(ids: string[]) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><WhoCard plan={{ audienceIds: ids } as never} update={() => {}} /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
const pill = (name: string) => host!.querySelector(`[aria-label="Audience: ${name}"]`);

describe("Who sees it", () => {
  it("shows a chosen set the library page did not return, read by its id", async () => {
    h.list.mockResolvedValue({ sets: [row("a", "First")], total: 40, limit: 50, offset: 0 });
    h.get.mockResolvedValue({ set: row("z", "Beyond the page") });
    await mount(["z"]);
    expect(h.get).toHaveBeenCalledWith("z");
    expect(pill("Beyond the page")?.getAttribute("aria-pressed")).toBe("true");
    expect(host!.textContent).toContain("39 more in Audiences");
  });
  it("leaves discarded and replaced sets out before the cap of twelve", async () => {
    const dead = Array.from({ length: 12 }, (_, i) => row(`d${i}`, `Dead ${i}`, i % 2 ? "discarded" : "superseded"));
    h.list.mockResolvedValue({ sets: [...dead, row("ok", "Usable")], total: 13, limit: 50, offset: 0 });
    await mount([]);
    expect(pill("Usable")).toBeTruthy();
    expect(pill("Dead 0")).toBeNull();
  });
});
