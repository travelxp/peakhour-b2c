// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstLight, LAST_LIGHT_CAP_MS, LAST_LIGHT_MS, useFirstLight } from "@/components/studio/easy/first-light";
import type { CreativeView } from "@/lib/api/creative-studio";
import { lightBoxes, readyCount, settledBoxes, type LightBox } from "@/lib/studio-first-light";

type P = { id: string; state: string; thumbUrl?: string };
/** The api's shape: a picture the safety check stopped is in the job's `pictures` and NOT in `previews`; "Not for me" is in `earlier`. */
const view = (o: { id?: string; previews?: P[]; earlier?: P[]; pictures?: P[]; job?: boolean }) =>
  ({
    id: o.id ?? "c1",
    previews: (o.previews ?? []).map((p) => ({ imageUrl: null, thumbUrl: null, ...p })),
    earlier: (o.earlier ?? []).map((p) => ({ imageUrl: null, thumbUrl: null, ...p })),
    jobs: o.pictures || o.job ? [{ id: "j", setId: "s", kind: "previews", state: "running", done: 0, total: 4, ...(o.pictures ? { pictures: o.pictures } : {}) }] : [],
  }) as unknown as CreativeView;
const state = (id: string, s: string) => ({ id, state: s });

describe("the boxes follow the api's own states", () => {
  it("★ each box is its own picture; one from an earlier press is not among them", () => {
    const boxes = lightBoxes(
      view({
        previews: [{ id: "old", state: "ready", thumbUrl: "/old.jpg" }, state("a", "rendering"), { id: "c", state: "ready", thumbUrl: "/c.jpg" }],
        earlier: [{ id: "d", state: "skipped", thumbUrl: "/d.jpg" }],
        pictures: [state("a", "rendering"), state("b", "dropped"), state("c", "ready"), state("d", "skipped")],
      }),
    )!;
    expect(boxes).toEqual([
      { id: "a", state: "making", src: null },
      { id: "b", state: "failed", src: null },
      { id: "c", state: "ready", src: "/c.jpg" },
      // set aside elsewhere while the others are made: it came through
      { id: "d", state: "ready", src: "/d.jpg" },
    ]);
    expect(readyCount(boxes)).toBe(2);
  });

  it("★ an api that doesn't list the pictures leaves every box being made, and shows no ending", () => {
    const boxes = lightBoxes(view({ job: true, previews: [state("old", "ready")] }))!;
    expect(boxes.map((b) => b.state)).toEqual(["making", "making", "making", "making"]);
    expect(settledBoxes(boxes, view({}))).toBeNull();
  });

  it("no press listed is not the same as four new boxes", () => {
    expect(lightBoxes(view({ previews: [state("a", "ready")] }))).toBeNull();
  });
});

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
const draw = (el: React.ReactNode) => act(async () => root.render(el));
const lights = () => [...host.querySelectorAll(".first-light")].map((e) => e.getAttribute("data-light"));
const fire = (type: "load" | "error", at = 0) => act(async () => void host.querySelectorAll("img")[at]!.dispatchEvent(new Event(type)));
const ready = (src: string, id = "a"): LightBox => ({ id, state: "ready", src });

describe("what is drawn", () => {
  it("★ the sun rises only when the picture has loaded; the words say its state at once", async () => {
    await draw(<FirstLight boxes={[ready("/a.jpg"), { id: "b", state: "failed", src: null }, { id: null, state: "making", src: null }]} />);
    expect(lights()).toEqual(["making", "failed", "making"]);
    expect([...host.querySelectorAll("li > span")].map((s) => s.textContent)).toEqual(["Ready", "Didn't come through", "Being made"]);
    await fire("load");
    expect(lights()).toEqual(["ready", "failed", "making"]);
  });

  it("★ a new signed address for the same picture neither downloads it again nor replays its sunrise", async () => {
    await draw(<FirstLight boxes={[ready("/a.jpg?sig=1")]} />);
    await draw(<FirstLight boxes={[ready("/a.jpg?sig=2")]} />);
    expect(host.querySelector("img")!.getAttribute("src")).toBe("/a.jpg?sig=1");
    await fire("load");
    await draw(<FirstLight boxes={[ready("/a.jpg?sig=3")]} />);
    expect(lights()).toEqual(["ready"]);
    expect(host.querySelector("img")!.getAttribute("src")).toBe("/a.jpg?sig=1");
  });

  it("a picture that can't be loaded has its sunrise without it, and the next address is tried", async () => {
    await draw(<FirstLight boxes={[ready("/a.jpg?sig=1")]} />);
    await fire("error");
    expect(lights()).toEqual(["ready"]);
    expect(host.querySelector("img")).toBeNull();
    await draw(<FirstLight boxes={[ready("/a.jpg?sig=2")]} />);
    expect(host.querySelector("img")!.getAttribute("src")).toBe("/a.jpg?sig=2");
  });
});

describe("the last sunrise", () => {
  function Page({ v, stage }: { v: CreativeView; stage: "making" | "pick" }) {
    const boxes = stage === "making" ? lightBoxes(v) : null;
    const { waiting, onShown } = useFirstLight(boxes && { creativeId: v.id, title: "T", boxes }, v, stage === "pick");
    return waiting ? <FirstLight boxes={waiting.boxes} onShown={onShown} /> : <b>options</b>;
  }
  const making = view({ previews: [{ id: "a", state: "ready", thumbUrl: "/a" }, state("b", "rendering")], pictures: [state("a", "ready"), state("b", "rendering")] });
  const done = (id = "c1") => view({ id, previews: [{ id: "a", state: "ready", thumbUrl: "/a" }, { id: "b", state: "ready", thumbUrl: "/b" }] });
  const pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
  const gone = () => host.textContent === "options";
  beforeEach(() => void vi.useFakeTimers());

  it("★ waits for the last picture to load, then for its sunrise", async () => {
    await draw(<Page v={making} stage="making" />);
    await fire("load", 0);
    await draw(<Page v={done()} stage="pick" />);
    await pass(LAST_LIGHT_MS + 500);
    expect(gone()).toBe(false);
    await fire("load", 1);
    expect(lights()).toEqual(["ready", "ready"]);
    await pass(LAST_LIGHT_MS - 1);
    expect(gone()).toBe(false);
    await pass(1);
    expect(gone()).toBe(true);
  });

  it("a download that never ends does not hold the page", async () => {
    await draw(<Page v={making} stage="making" />);
    await draw(<Page v={done()} stage="pick" />);
    await pass(LAST_LIGHT_CAP_MS);
    expect(gone()).toBe(true);
  });

  it("★ a read between the press ending and the creative moving on keeps the boxes it had", async () => {
    await draw(<Page v={making} stage="making" />);
    await fire("load", 0);
    await draw(<Page v={done()} stage="making" />);
    expect([...host.querySelectorAll("li > span")].map((s) => s.textContent)).toEqual(["Ready", "Ready"]);
    expect(lights()[0]).toBe("ready");
  });

  it("★ the boxes of one post are never shown over another", async () => {
    await draw(<Page v={making} stage="making" />);
    await draw(<Page v={done("c2")} stage="pick" />);
    expect(gone()).toBe(true);
  });

  it("nothing is held for a press this page never saw, nor with reduced motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await draw(<Page v={done()} stage="pick" />);
    expect(gone()).toBe(true);
    await draw(<Page v={making} stage="making" />);
    await draw(<Page v={done()} stage="pick" />);
    await pass(0);
    expect(gone()).toBe(true);
  });
});
