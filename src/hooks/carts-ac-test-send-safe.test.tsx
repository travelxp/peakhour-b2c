// @vitest-environment jsdom
/** MERGE BEFORE api#2755: SEND_REJECTED (and SEND_FAILED) record a failed test, so the overview is read AGAIN after them, and the error words stay on screen after that read. Real react-query. */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const post = vi.hoisted(() => ({ code: "SEND_REJECTED" }));
vi.mock("@/lib/api", async () => {
  class ApiError extends Error { constructor(public code: string, message: string, public status: number) { super(message); } }
  return { ApiError, api: { post: vi.fn(async () => { throw new ApiError(post.code, "x", 502); }), get: vi.fn() } };
});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }], business: { _id: "b" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m", store: { merchantId: "m" }, path: (p: string) => p }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: String, formatDateTime: String, formatDate: String, formatRelativeTime: () => "now" }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const { TestSender } = await import("@/components/commerce/carts-ac-parts");

describe("a rejected or failed send", () => {
  for (const code of ["SEND_REJECTED", "SEND_FAILED"]) {
    it(`${code}: the overview is read again, and its own words stay on screen after that read`, async () => {
      post.code = code;
      const qc = new QueryClient();
      let reads = 0;
      const unsub = new QueryObserver(qc, { queryKey: ["wa-marketing", "overview", "o", "b", "m"], queryFn: async () => ++reads, staleTime: Infinity }).subscribe(() => {});
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      const host = document.createElement("div");
      const root = createRoot(host);
      await act(async () => { root.render(<QueryClientProvider client={qc}><TestSender extras={{ test: null, profilePhoneMask: "•••1" }} /></QueryClientProvider>); });
      await act(async () => { host.querySelector("button")!.click(); await new Promise((r) => setTimeout(r, 80)); });
      expect(reads).toBe(2); // the api records the failed test: the status must show it
      expect(host.textContent).toContain(code === "SEND_REJECTED" ? "WhatsApp refused the test" : "couldn't confirm that the test was sent");
      unsub();
      await act(async () => root.unmount());
    });
  }
});
