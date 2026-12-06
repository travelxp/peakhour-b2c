// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get, post: h.post, patch: h.patch, delete: h.del } }));

const hooks = await import("./use-ask-threads");

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  h.get.mockReset().mockResolvedValue({ threads: [] });
  h.post.mockReset().mockResolvedValue({});
  h.patch.mockReset().mockResolvedValue({});
  h.del.mockReset().mockResolvedValue({});
});
afterEach(() => undefined);

/** Renders `use()` once inside a QueryClient and returns what it gave back, with the client. */
async function run<T>(use: () => T, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const out: { current: T } = { current: undefined as T };
  const el = document.createElement("div");
  const root = createRoot(el);
  function Probe() {
    const value = use();
    useEffect(() => {
      out.current = value;
    });
    return null;
  }
  await act(async () => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
  await act(async () => new Promise((r) => setTimeout(r, 10)));
  return { out, qc, unmount: () => act(() => root.unmount()) };
}

describe("thread list", () => {
  it("builds the query string from scope and q", () => {
    expect(hooks.askThreadsPath()).toBe("/v1/ask/threads");
    expect(hooks.askThreadsPath({ scope: "all", q: " tea " })).toBe("/v1/ask/threads?scope=all&q=tea");
  });
  it("keeps every list query under the ['ask-threads'] prefix so one invalidation refreshes them all", async () => {
    const r = await run(() => [hooks.useAskThreads(), hooks.useAskThreads({ scope: "all", q: "x" })]);
    const keys = r.qc.getQueryCache().findAll({ queryKey: ["ask-threads"] }).map((q) => q.queryKey);
    expect(keys).toHaveLength(2);
    r.unmount();
  });
});

describe("rename and delete", () => {
  it("rename refreshes the list and the thread, on failure too", async () => {
    const r = await run(() => hooks.useRenameAskThread());
    const spy = vi.spyOn(r.qc, "invalidateQueries");
    await act(async () => r.out.current.mutateAsync({ threadId: "t1", title: "New" }));
    expect(h.patch).toHaveBeenCalledWith("/v1/ask/threads/t1", { title: "New" });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ask-threads"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ask-thread", "t1"] });
    spy.mockClear();
    h.patch.mockRejectedValue(new Error("no"));
    await act(async () => r.out.current.mutateAsync({ threadId: "t1", title: "x" }).catch(() => undefined));
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ask-threads"] });
    r.unmount();
  });
  it("delete drops the thread's cached read and refreshes the list", async () => {
    const r = await run(() => hooks.useDeleteAskThread());
    r.qc.setQueryData(["ask-thread", "t1"], { threadId: "t1" });
    const spy = vi.spyOn(r.qc, "invalidateQueries");
    await act(async () => r.out.current.mutateAsync({ threadId: "t1" }));
    expect(h.del).toHaveBeenCalledWith("/v1/ask/threads/t1");
    expect(r.qc.getQueryData(["ask-thread", "t1"])).toBeUndefined();
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ask-threads"] });
    r.unmount();
  });
});

describe("confirmed cards", () => {
  it("merges the api's list with this session's, and tells the api through the one mark route", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["ask-thread", "t1"], { threadId: "t1", confirmedCards: ["old"] });
    const r = await run(() => hooks.useConfirmedCards("t1"), qc);
    expect([...r.out.current.ids]).toEqual(["old"]);
    await act(async () => r.out.current.mark("new"));
    expect(h.post).toHaveBeenCalledWith("/v1/ask/threads/t1/cards/new/confirmed");
    expect([...r.out.current.ids].sort()).toEqual(["new", "old"]);
    r.unmount();
  });
  it("still shows a card done when the api refuses the mark", async () => {
    h.post.mockRejectedValue(new Error("no"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = await run(() => hooks.useConfirmedCards("t2"));
    await act(async () => r.out.current.mark("c1"));
    expect(r.out.current.ids.has("c1")).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
    r.unmount();
  });
});
