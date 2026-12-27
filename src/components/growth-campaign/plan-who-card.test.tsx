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
function Harness({ start }: { start: string[] }) {
  const [ids, setIds] = React.useState(start);
  return <WhoCard plan={{ audienceIds: ids, apps: {} } as never} update={(p: { audienceIds?: string[] }) => p.audienceIds && setIds(p.audienceIds)} />;
}
async function mountStateful(ids: string[]) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><Harness start={ids} /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
async function mount(ids: string[]) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={new QueryClient()}><WhoCard plan={{ audienceIds: ids, apps: {} } as never} update={() => {}} /></QueryClientProvider>); });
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
    expect(host!.textContent).toContain("More in Audiences.");
    expect(host!.textContent).not.toMatch(/\d+ more in Audiences/);
  });
  it("leaves discarded and replaced sets out before the cap of twelve", async () => {
    const dead = Array.from({ length: 12 }, (_, i) => row(`d${i}`, `Dead ${i}`, i % 2 ? "discarded" : "superseded"));
    h.list.mockResolvedValue({ sets: [...dead, row("ok", "Usable")], total: 13, limit: 50, offset: 0 });
    await mount([]);
    expect(pill("Usable")).toBeTruthy();
    expect(pill("Dead 0")).toBeNull();
  });
  it("keeps a pill when it is un-chosen, so it can be chosen again (a chosen one beyond the first twelve, and one read by id)", async () => {
    const many = Array.from({ length: 20 }, (_, i) => row(`s${i}`, `Set ${i}`));
    h.list.mockResolvedValue({ sets: many, total: 20, limit: 50, offset: 0 });
    h.get.mockResolvedValue({ set: row("z", "Beyond") });
    await mountStateful(["s14", "z"]);
    for (const n of ["Set 14", "Beyond"]) {
      await act(async () => { (pill(n) as HTMLElement).click(); });
      expect(pill(n)?.getAttribute("aria-pressed")).toBe("false");
      await act(async () => { (pill(n) as HTMLElement).click(); });
      expect(pill(n)?.getAttribute("aria-pressed")).toBe("true");
    }
    expect(host!.querySelectorAll('[aria-label^="Audience: "]').length).toBe(12);
  });
  it("counts what is choosable and not shown: 15 usable, 12 shown, 3 more", async () => {
    const fifteen = Array.from({ length: 15 }, (_, i) => row(`s${i}`, `Set ${i}`));
    h.list.mockResolvedValue({ sets: [...fifteen, row("dead", "Dead", "discarded")], total: 16, limit: 50, offset: 0 });
    await mount([]);
    expect(host!.querySelectorAll('[aria-label^="Audience: "]').length).toBe(12);
    expect(host!.textContent).toContain("3 more in Audiences.");
  });
  it("says 'No audiences yet' only for an empty library; all-discarded is a different line with no more-line", async () => {
    h.list.mockResolvedValue({ sets: [], total: 0, limit: 50, offset: 0 });
    await mount([]);
    expect(host!.textContent).toContain("No audiences yet");
    act(() => root?.unmount()); host?.remove();
    h.list.mockResolvedValue({ sets: [row("d1", "A", "discarded"), row("d2", "B", "superseded")], total: 2, limit: 50, offset: 0 });
    await mount([]);
    expect(host!.textContent).not.toContain("No audiences yet");
    expect(host!.textContent).toContain("No audience you can use");
    expect(host!.textContent).not.toMatch(/more in Audiences/i);
  });
});
