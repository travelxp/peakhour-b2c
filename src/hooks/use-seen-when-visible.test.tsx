// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post } }));
const { forgetPosted, SEEN_AFTER_MS, useSeenWhenVisible } = await import("./use-seen-when-visible");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let observers: Array<(e: unknown[]) => void> = [];
class FakeObserver {
  constructor(private cb: (e: unknown[]) => void) {}
  observe() {
    observers.push(this.cb);
  }
  disconnect() {
    observers = observers.filter((o) => o !== this.cb);
  }
}
const see = (ratio: number, height = 100) => act(() => observers.forEach((o) => o([{ isIntersecting: ratio > 0, intersectionRatio: ratio, intersectionRect: { height }, rootBounds: { height: 800 } }])));
const visibility = (v: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};
const wait = (ms = SEEN_AFTER_MS) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

function Box({ id = "m1", seen = false, onSeen }: { id?: string; seen?: boolean; onSeen?: () => void }) {
  const ref = useSeenWhenVisible(id, seen, onSeen);
  return <div ref={ref}>notice</div>;
}
let root: Root;
const mount = (el: React.ReactElement) => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root.render(el));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  observers = [];
  forgetPosted();
  post.mockReset().mockResolvedValue({ seen: true });
  visibility("visible");
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("seen is said only for what was really on screen", () => {
  it("the change is read again once it is recorded, and not when it could not be", async () => {
    const onSeen = vi.fn();
    post.mockRejectedValueOnce(new Error("down"));
    mount(<Box onSeen={onSeen} />);
    see(1);
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    expect(onSeen).not.toHaveBeenCalled();
    see(0);
    see(1);
    await wait();
    expect(onSeen).toHaveBeenCalledTimes(1);
  });

  it("once, after a moment half in view", async () => {
    mount(<Box />);
    await wait();
    expect(post).not.toHaveBeenCalled(); // mounted is not seen
    see(0.6);
    await wait(SEEN_AFTER_MS - 1);
    expect(post).not.toHaveBeenCalled();
    await wait(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/v1/billing/price-change/m1/seen", {});
    see(0);
    see(1);
    await wait();
    act(() => root.unmount());
    mount(<Box />);
    see(1);
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });
  it("★not for a sliver, nor for one scrolled past", async () => {
    mount(<Box />);
    see(0.25);
    await wait();
    see(1);
    await wait(SEEN_AFTER_MS / 2);
    see(0);
    await wait();
    expect(post).not.toHaveBeenCalled();
  });
  it("a tall one filling half the window counts", async () => {
    mount(<Box />);
    see(0.3, 500);
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });
  it("★not in a hidden tab, and then once the tab is looked at", async () => {
    visibility("hidden");
    mount(<Box />);
    see(1);
    await wait();
    expect(post).not.toHaveBeenCalled();
    visibility("visible");
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });
  it("not when the api already has it, nor where visibility cannot be told", async () => {
    mount(<Box seen />);
    see(1);
    await wait();
    act(() => root.unmount());
    vi.stubGlobal("IntersectionObserver", undefined);
    mount(<Box />);
    await wait();
    expect(post).not.toHaveBeenCalled();
  });
  it("a send that failed is sent again the next time it is on screen", async () => {
    post.mockRejectedValueOnce(new Error("offline"));
    mount(<Box />);
    see(1);
    await wait();
    act(() => root.unmount());
    mount(<Box />);
    see(1);
    await wait();
    expect(post).toHaveBeenCalledTimes(2);
  });
});
