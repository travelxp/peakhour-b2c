// @vitest-environment jsdom
/** Round 7 (2026-12-25): a store switch while a test send is in flight must not move the send's wait record or refetch under the new store. The key is captured when the send STARTS. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const st = vi.hoisted(() => ({ merchant: "A", release: null as null | ((v: unknown) => void) }));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn(() => new Promise((r) => { st.release = r; })), get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o" }, business: { _id: "b" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: st.merchant, store: { merchantId: st.merchant }, path: (p: string) => p }) }));
const { useSendCartTest, testWaitKey } = await import("@/hooks/use-wa-marketing");

let host: HTMLDivElement;
let root: Root;
let qc: QueryClient;
function Probe() { const m = useSendCartTest(); return <button id="go" onClick={() => m.mutate()}>go</button>; }
const view = () => <QueryClientProvider client={qc}><Probe /></QueryClientProvider>;
beforeEach(() => { qc = new QueryClient(); st.merchant = "A"; host = document.createElement("div"); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); });

describe("useSendCartTest keeps the store the send started in", () => {
  it("send on A, switch to B, then the POST returns: the wait record is A's, B has none, only A's overview is refetched", async () => {
    await act(async () => root.render(view()));
    const aKey = ["wa-marketing", "overview", "o", "b", "A"];
    const bKey = ["wa-marketing", "overview", "o", "b", "B"];
    qc.setQueryData(aKey, { recovery: {} });
    qc.setQueryData(bKey, { recovery: {} });
    await act(async () => { host.querySelector<HTMLButtonElement>("#go")!.click(); });
    st.merchant = "B";
    await act(async () => root.render(view())); // the page now renders store B
    await act(async () => { st.release?.({ sentAt: "2026-12-24T10:00:00.000Z", status: "sent" }); await new Promise((r) => setTimeout(r, 30)); });
    expect(qc.getQueryData(testWaitKey(["o", "b", "A"]))).toBeTruthy();
    expect(qc.getQueryData(testWaitKey(["o", "b", "B"]))).toBeUndefined();
    expect(qc.getQueryState(aKey)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(bKey)?.isInvalidated).toBe(false);
  });
});
