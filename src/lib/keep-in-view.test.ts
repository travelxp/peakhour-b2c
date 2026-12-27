import { afterEach, describe, expect, it, vi } from "vitest";
import { keepInView } from "./keep-in-view";

afterEach(() => vi.useRealTimers());

function rig() {
  let fire: () => void = () => {};
  const disconnect = vi.fn();
  const listeners = new Map<string, () => void>();
  const el = { scrollIntoView: vi.fn() };
  const win = { addEventListener: (e: string, f: () => void) => void listeners.set(e, f), removeEventListener: (e: string) => void listeners.delete(e) };
  const makeObserver = (cb: () => void) => {
    fire = cb;
    return { observe: vi.fn(), disconnect };
  };
  return { el, win, makeObserver, fire: () => fire(), disconnect, listeners };
}

describe("keepInView", () => {
  it("scrolls at once and again every time the layout resizes under it", () => {
    vi.useFakeTimers();
    const r = rig();
    keepInView(r.el, { observe: {}, win: r.win as never, makeObserver: r.makeObserver });
    expect(r.el.scrollIntoView).toHaveBeenCalledTimes(1);
    r.fire();
    r.fire();
    expect(r.el.scrollIntoView).toHaveBeenCalledTimes(3);
  });
  it("stops after a short window", () => {
    vi.useFakeTimers();
    const r = rig();
    keepInView(r.el, { observe: {}, win: r.win as never, makeObserver: r.makeObserver, ms: 1000 });
    vi.advanceTimersByTime(1001);
    r.fire();
    expect(r.el.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(r.disconnect).toHaveBeenCalled();
  });
  it("stops the moment the person scrolls or presses a key, so it never fights them", () => {
    vi.useFakeTimers();
    const r = rig();
    keepInView(r.el, { observe: {}, win: r.win as never, makeObserver: r.makeObserver });
    r.listeners.get("wheel")!();
    r.fire();
    expect(r.el.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(r.listeners.size).toBe(0);
  });
  it("still scrolls once where no observer exists", () => {
    vi.useFakeTimers();
    const r = rig();
    const stop = keepInView(r.el, { observe: {}, win: r.win as never });
    expect(r.el.scrollIntoView).toHaveBeenCalledTimes(1);
    stop();
  });
});
