// @vitest-environment jsdom
// Publish reply: the page reads the reviews again after the answer, so a posted reply shows as published (M-3). A refusal reads again too: "already replied" means the page was out of date.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { post: h.post, get: vi.fn(async () => ({})) }, newActionKey: () => "k" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o1" }, business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { merchantId: "m1" }, path: (p: string) => p }) }));

const { usePublishReply } = await import("./use-commerce-console");

function Probe() {
  const publish = usePublishReply();
  return <button id="go" onClick={() => publish.mutate({ reviewId: "r1" })}>go</button>;
}

let cleanup = () => {};
afterEach(() => cleanup());

describe("usePublishReply", () => {
  for (const [name, answer] of [["success", () => Promise.resolve({})], ["refusal", () => Promise.reject(new Error("already replied"))]] as const) {
    it(`reads the reviews again after a ${name}`, async () => {
      h.post.mockImplementationOnce(answer);
      const qc = new QueryClient();
      const spy = vi.spyOn(qc, "invalidateQueries").mockImplementation((() => Promise.resolve()) as never);
      const host = document.createElement("div");
      document.body.appendChild(host);
      const root = createRoot(host);
      cleanup = () => {
        act(() => root.unmount());
        host.remove();
      };
      await act(async () => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
      await act(async () => host.querySelector<HTMLButtonElement>("#go")!.click());
      await vi.waitFor(() => expect(spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0])).toContain("commerce-reputation-list"));
      expect(spy).toHaveBeenCalledTimes(3);
    });
  }
});
