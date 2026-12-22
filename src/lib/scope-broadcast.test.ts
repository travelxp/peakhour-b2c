import { afterEach, describe, expect, it, vi } from "vitest";
import { SCOPE_CHANNEL, broadcastScopeChange, listenScopeChange } from "./auth-session";

vi.mock("./auth", () => ({ getMe: vi.fn() }));

/** A BroadcastChannel stand-in: a post reaches every OTHER open instance of the same name, never the poster (as the real one). */
class FakeChannel {
  static open = new Set<FakeChannel>();
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(public name: string) {
    FakeChannel.open.add(this);
  }
  postMessage(data: unknown) {
    for (const c of FakeChannel.open) if (c !== this && c.name === this.name) c.onmessage?.({ data } as MessageEvent);
  }
  close() {
    FakeChannel.open.delete(this);
  }
}

afterEach(() => {
  FakeChannel.open.clear();
  vi.unstubAllGlobals();
});

describe("cross-tab scope change", () => {
  it("another tab's switch reaches the listener", () => {
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const seen = vi.fn();
    const stop = listenScopeChange(seen);
    new FakeChannel(SCOPE_CHANNEL).postMessage(JSON.stringify({ tab: "some-other-tab", at: 1 }));
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
  });

  it("a tab's own broadcast does not trigger its own listener (no echo loop)", () => {
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const seen = vi.fn();
    const stop = listenScopeChange(seen);
    broadcastScopeChange();
    expect(seen).not.toHaveBeenCalled();
    stop();
  });

  it("broadcastScopeChange posts on the scope channel", () => {
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const got: unknown[] = [];
    const rx = new FakeChannel(SCOPE_CHANNEL);
    rx.onmessage = (e) => got.push(e.data);
    broadcastScopeChange();
    expect(got).toHaveLength(1);
  });

  it("falls back to the storage event when BroadcastChannel is absent", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const handlers: Array<(e: unknown) => void> = [];
    vi.stubGlobal("window", { addEventListener: (_: string, h: (e: unknown) => void) => handlers.push(h), removeEventListener: vi.fn() });
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { setItem: (k: string, v: string) => store.set(k, v) });
    const seen = vi.fn();
    listenScopeChange(seen);
    broadcastScopeChange();
    const [key, value] = [...store.entries()][0];
    handlers[0]({ key, newValue: value }); // our own write: ignored
    expect(seen).not.toHaveBeenCalled();
    handlers[0]({ key, newValue: JSON.stringify({ tab: "other", at: 2 }) });
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("what a tab does when ANOTHER tab switched (review round 1)", () => {
  it("cancels, drops and RESETS scoped queries (mounted observers refetch), re-reads /me, and leaves the me query alone", async () => {
    const { applyForeignScopeChange } = await import("./auth-session");
    const calls: string[] = [];
    const qc = {
      cancelQueries: vi.fn(async () => void calls.push("cancel")),
      removeQueries: vi.fn(() => void calls.push("remove")),
      resetQueries: vi.fn(async () => void calls.push("reset")),
    };
    const refetchMe = vi.fn(async () => void calls.push("me"));
    await applyForeignScopeChange(qc as never, refetchMe);
    expect(calls).toEqual(["cancel", "remove", "me", "reset"]);
    // the predicate of each call keeps the me query out
    for (const fn of [qc.cancelQueries, qc.removeQueries, qc.resetQueries]) {
      const { predicate } = (fn.mock.calls as unknown as [{ predicate: (q: { queryKey: unknown[] }) => boolean }][])[0]![0];
      expect(predicate({ queryKey: ["jobs"] })).toBe(true);
      expect(predicate({ queryKey: ["me"] })).toBe(false);
    }
  });
});
