// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ post: vi.fn(async () => ({ ok: true })), get: vi.fn(async () => ({})), store: { store: { merchantId: "m1" } as { merchantId: string } | null, path: (p: string) => p } }));
vi.mock("@/lib/api", () => ({ api: { post: h.post, get: h.get }, newActionKey: () => "k" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o1" }, business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => h.store }));

const { INSIGHTS_KEY } = await import("@/lib/nav-queries");
const { useAnswerChat, useSetChatAside, useAssistantWhere } = await import("./use-commerce-console");

let host: HTMLDivElement;
let root: Root;
let qc: QueryClient;
let calls: Array<readonly unknown[] | undefined>;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  calls = [];
  vi.spyOn(qc, "invalidateQueries").mockImplementation(((f?: { queryKey?: readonly unknown[] }) => (calls.push(f?.queryKey), Promise.resolve())) as never);
  h.post.mockClear();
  h.get.mockClear();
  h.store.store = { merchantId: "m1" };
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const KEYS = ["kb-entries", "kb-requests", "kb-suggestions", "kb-findings"];

function Probe({ run }: { run: "aside" | "answer" }) {
  const aside = useSetChatAside();
  const answer = useAnswerChat();
  return <button id="go" onClick={() => (run === "aside" ? aside.mutate("t1") : answer.mutate({ threadId: "t1", content: "Yes" }))}>go</button>;
}

async function press(run: "aside" | "answer") {
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <Probe run={run} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    (host.querySelector("#go") as HTMLButtonElement).click();
  });
  await act(async () => {});
}

describe("the chat mutations refresh what every knowledge change refreshes", () => {
  for (const run of ["aside", "answer"] as const) {
    it(`${run}: entries, requests, suggestions, findings, Insights and the Left to confirm list`, async () => {
      await press(run);
      expect(h.post).toHaveBeenCalledTimes(1);
      const keys = calls.map((k) => k?.[0]);
      for (const k of KEYS) expect(keys).toContain(k);
      // Insights' own key and the Console's left-to-confirm family
      expect(calls.some((k) => k?.[0] === "commerce-console" && k?.[1] === "left-to-confirm")).toBe(true);
      expect(keys).toContain(INSIGHTS_KEY);
    });
  }
});

function Where() {
  const q = useAssistantWhere();
  return <span id="s">{q.fetchStatus}</span>;
}

describe("Where it's on is read only for a business with a connected store", () => {
  it("no store: no read is made (the api would answer 400, which the page would show as a failed read)", async () => {
    h.store.store = null;
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <Where />
        </QueryClientProvider>,
      );
    });
    expect(host.querySelector("#s")!.textContent).toBe("idle");
    expect(h.get).not.toHaveBeenCalled();
  });
  it("a connected store: it reads", async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <Where />
        </QueryClientProvider>,
      );
    });
    // the call itself, not "fetching": the fake answers at once, so the read may already be over here
    expect(h.get).toHaveBeenCalledTimes(1);
  });
});
