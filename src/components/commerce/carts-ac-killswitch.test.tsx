// @vitest-environment jsdom
/** ★ The emergency stop changes what cart reminders would do, so saving it also refetches the WhatsApp status and an on-screen dry run (review 2026-12-24). Real react-query. */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/api", () => ({ api: { put: vi.fn(async () => ({ killSwitch: true })), get: vi.fn(), post: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m", path: (p: string) => p }) }));

const { useSetKillSwitch } = await import("@/hooks/use-commerce-autonomy");

describe("useSetKillSwitch", () => {
  it("refetches an on-screen cart dry run and the wa-marketing status", async () => {
    const qc = new QueryClient();
    let dry = 0;
    let status = 0;
    const sub = [
      new QueryObserver(qc, { queryKey: ["wa-marketing", "cart-dry-run", "o"], queryFn: async () => ++dry, staleTime: Infinity }).subscribe(() => {}),
      new QueryObserver(qc, { queryKey: ["wa-marketing", "overview", "o"], queryFn: async () => ++status, staleTime: Infinity }).subscribe(() => {}),
    ];
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    function Probe() { const m = useSetKillSwitch(); return <button id="go" onClick={() => m.mutate(true)}>go</button>; }
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
    await act(async () => { host.querySelector<HTMLButtonElement>("#go")!.click(); await new Promise((r) => setTimeout(r, 60)); });
    expect(dry).toBe(2);
    expect(status).toBe(2);
    sub.forEach((u) => u());
    await act(async () => root.unmount());
  });
});
