// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstLight, LAST_LIGHT_MS, useLastLight } from "@/components/studio/easy/first-light";
import type { CreativeView } from "@/lib/api/creative-studio";
import { lightBoxes, settledBoxes, type LightBox } from "@/lib/studio-first-light";

/** The api's shape: a picture the safety check stopped is in the job's `pictures` and NOT in `previews`. */
const view = (previews: Array<{ id: string; state: string; thumbUrl?: string }>, pictures?: Array<{ id: string; state: string }>, kind = "previews") =>
  ({ previews: previews.map((p) => ({ imageUrl: null, thumbUrl: null, ...p })), jobs: pictures || kind === "old" ? [{ id: "j", setId: "s", kind: kind === "old" ? "previews" : kind, state: "running", done: 0, total: 4, pictures }] : [] }) as unknown as CreativeView;

describe("the boxes follow the api's own states", () => {
  it("★ each box is its own picture: one ready, one stopped by the safety check, two still being made", () => {
    const v = view([{ id: "a", state: "rendering" }, { id: "c", state: "ready", thumbUrl: "/c.jpg" }, { id: "d", state: "rendering" }], [{ id: "a", state: "rendering" }, { id: "b", state: "dropped" }, { id: "c", state: "ready" }, { id: "d", state: "rendering" }]);
    expect(lightBoxes(v, 4)).toEqual([
      { id: "a", state: "making", src: null },
      { id: "b", state: "failed", src: null },
      { id: "c", state: "ready", src: "/c.jpg" },
      { id: "d", state: "making", src: null },
    ]);
  });

  it("2 more: the pictures made before are not among the boxes", () => {
    const v = view([{ id: "old", state: "ready", thumbUrl: "/old.jpg" }, { id: "n1", state: "rendering" }, { id: "n2", state: "rendering" }], [{ id: "n1", state: "rendering" }, { id: "n2", state: "rendering" }], "more");
    expect(lightBoxes(v, 2).map((b) => b.id)).toEqual(["n1", "n2"]);
  });

  it("★ an api that doesn't list the pictures leaves every box being made, and shows no ending", () => {
    const boxes = lightBoxes(view([{ id: "old", state: "ready", thumbUrl: "/old.jpg" }], undefined, "old"), 4);
    expect(boxes.map((b) => b.state)).toEqual(["making", "making", "making", "making"]);
    expect(settledBoxes(boxes, view([]))).toBeNull();
  });

  it("once the press has ended, each box takes its picture's last state; one that is gone did not come through", () => {
    const last: LightBox[] = ["a", "b", "c"].map((id) => ({ id, state: "making", src: null }));
    expect(settledBoxes(last, view([{ id: "a", state: "ready", thumbUrl: "/a.jpg" }, { id: "c", state: "failed" }]))!.map((b) => b.state)).toEqual(["ready", "failed", "failed"]);
  });
});

describe("what is drawn", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement("div");
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const lights = () => [...host.querySelectorAll(".first-light")].map((e) => e.getAttribute("data-light"));

  it("★ the sun rises only when the picture has loaded; the words say its state at once", async () => {
    await act(async () => root.render(<FirstLight boxes={[{ id: "a", state: "ready", src: "/a.jpg" }, { id: "b", state: "failed", src: null }, { id: null, state: "making", src: null }]} />));
    expect(lights()).toEqual(["making", "failed", "making"]);
    expect([...host.querySelectorAll("li > span")].map((s) => s.textContent)).toEqual(["Option 1 · ready", "Option 2 · didn't come through, not charged", "Option 3 · being made"]);
    await act(async () => void host.querySelector("img")!.dispatchEvent(new Event("load")));
    expect(lights()).toEqual(["ready", "failed", "making"]);
  });

  const Hold = ({ now }: { now: { n: number } | null }) => <i>{useLastLight(now)?.n ?? "none"}</i>;
  const show = (now: { n: number } | null) => act(async () => root.render(<Hold now={now} />));

  it("the last boxes stay for one sunrise after the press ends, then go", async () => {
    vi.useFakeTimers();
    await show({ n: 1 });
    await show({ n: 2 });
    expect(host.textContent).toBe("none");
    await show(null);
    expect(host.textContent).toBe("2");
    await act(async () => void vi.advanceTimersByTime(LAST_LIGHT_MS - 1));
    expect(host.textContent).toBe("2");
    await act(async () => void vi.advanceTimersByTime(1));
    expect(host.textContent).toBe("none");
  });

  it("nothing is held for a press this page never saw, nor with reduced motion", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await show(null);
    expect(host.textContent).toBe("none");
    await show({ n: 1 });
    await show(null);
    await act(async () => void vi.advanceTimersByTime(0));
    expect(host.textContent).toBe("none");
  });
});
