// @vitest-environment jsdom
/** ★ Every switch that decides the cart button's hiddenReason or whatsappReady refetches the wa-marketing status (review round 3, 2026-12-24). Real react-query. */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(async () => ({ paused: true, changed: true, whatsappOrderOnly: {} })), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b" }, org: { _id: "o" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m", store: { merchantId: "m" }, path: (p: string) => p }) }));

const hooks = await import("@/hooks/use-inbox-desk");
const wa = await import("@/hooks/use-wa-marketing");

async function run(useHook: () => { mutate: (v: never) => void }, arg: unknown) {
  const qc = new QueryClient();
  let overview = 0;
  const unsub = new QueryObserver(qc, { queryKey: ["wa-marketing", "overview", "o", "b", "m"], queryFn: async () => ++overview, staleTime: Infinity }).subscribe(() => {});
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  function Probe() { const m = useHook(); return <button id="go" onClick={() => m.mutate(arg as never)}>go</button>; }
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>); });
  await act(async () => { host.querySelector<HTMLButtonElement>("#go")!.click(); await new Promise((r) => setTimeout(r, 80)); });
  unsub();
  await act(async () => root.unmount());
  return overview;
}

describe("switches behind the cart button's hiddenReason", () => {
  it("pausing the assistant refetches the wa-marketing status", async () => {
    expect(await run(hooks.useSetAiPause as never, true)).toBe(2);
  });
  it("the inbox-only (order messages only) switch refetches it too", async () => {
    expect(await run(hooks.useSetWhatsappOrderOnly as never, { onlyOrderMessages: true })).toBe(2);
  });
  it("a failed test send still refetches the status (the api records the failure)", async () => {
    const { api } = await import("@/lib/api");
    (api.post as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("502"));
    expect(await run(wa.useSendCartTest as never, undefined)).toBe(2);
  });
});
