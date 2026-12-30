import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/** The free edits of a designed ad: what counts as saved, and what is sent when the page is left. */

const sent: Array<{ base: number; op: unknown }> = [];
let refusals: Array<ApiError | null> = [];
let hold: Promise<void> | null = null;
let version = 1;

vi.mock("@/lib/api/creative-studio", async (orig) => ({
  ...(await orig<object>()),
  studioApi: {
    tweak: async (_c: string, _p: string, base: number, op: unknown) => {
      sent.push({ base, op });
      if (hold) await hold;
      const no = refusals.shift();
      if (no) throw no;
      if (base !== version) throw new ApiError("VERSION_CONFLICT", "changed", 409);
      version++;
      return { layoutVersion: version, lapsed: false, preview: { id: "v1", layoutVersion: version } };
    },
  },
}));

const { AdEditor } = await import("./use-ad-edits");

const editor = () => {
  const qc = new QueryClient();
  qc.setQueryData(["studio-creative", "o", "b", "c1"], { id: "c1", previews: [{ id: "v1", layoutVersion: 1 }] });
  return new AdEditor(qc, "c1", "v1");
};
/** An editor whose ad is on screen, as the Edit step has it. */
const shown = () => {
  const e = editor();
  e.subscribe(() => {});
  return e;
};
const headline = (text: string) => ({ op: "words.set", part: "headline", text });
const settle = () => new Promise((r) => setTimeout(r, 10));

beforeEach(() => {
  sent.length = 0;
  refusals = [];
  hold = null;
  version = 1;
});

describe("flush", () => {
  it("is false while typed words are too long to be saved", async () => {
    refusals = [new ApiError("AD_WORDS_TOO_LONG", "too long", 422), new ApiError("AD_WORDS_TOO_LONG", "too long", 422)];
    const e = editor();
    e.type("headline", "Far too long");
    expect(await e.flush()).toBe(false);
    expect(e.snapshot().notice).toEqual({ kind: "tooLong", part: "headline" });
    expect(await e.flush()).toBe(false);
  });

  it("sends words that failed to save again, and is true once they are saved", async () => {
    refusals = [new ApiError("SERVER", "no", 500)];
    const e = shown();
    e.type("headline", "Mine");
    expect(await e.flush()).toBe(false);
    expect(await e.flush()).toBe(true);
    expect(sent.map((s) => s.op)).toEqual([headline("Mine"), headline("Mine")]);
    expect(e.snapshot().notice).toBeNull();
  });

  it("does not stay false after a change made elsewhere, or a move that failed", async () => {
    refusals = [new ApiError("VERSION_CONFLICT", "changed", 409)];
    const e = shown();
    e.type("headline", "Mine");
    expect(await e.flush()).toBe(false);
    expect(await e.flush()).toBe(true);
    refusals = [new ApiError("SERVER", "no", 500)];
    e.move("headline", 0.2, 0.2);
    expect(await e.flush()).toBe(false);
    expect(await e.flush()).toBe(true);
  });

  it("stays false, and keeps what was said, until an ad that was not on screen is opened", async () => {
    refusals = [new ApiError("SERVER", "no", 500)];
    const e = editor();
    e.move("headline", 0.2, 0.2);
    expect(await e.flush()).toBe(false);
    expect(await e.flush()).toBe(false);
    expect(e.snapshot().notice).toEqual({ kind: "failed" });
    e.subscribe(() => {});
    expect(await e.flush()).toBe(true);
  });

  it("does not call nothing to undo a failure", async () => {
    refusals = [new ApiError("NOTHING_TO_UNDO", "nothing", 422)];
    const e = editor();
    e.act({ op: "undo" });
    expect(await e.flush()).toBe(true);
    expect(e.snapshot().notice).toBeNull();
  });
});

describe("leaving the page", () => {
  it("sends what is pending as moves, then words, one after the other in versions", async () => {
    let release = () => {};
    hold = new Promise<void>((r) => (release = r));
    const e = editor();
    e.act({ op: "words.colour", part: "headline", paletteKey: "primary" });
    await settle();
    e.type("headline", "One");
    e.type("offer", "Two");
    e.move("headline", 0.3, 0.3, 400);
    e.flushNow();
    await settle();
    expect(sent.slice(1)).toEqual([
      { base: 2, op: { op: "part.move", part: "headline", x: 0.3, y: 0.3 } },
      { base: 3, op: [headline("One"), { op: "words.set", part: "offer", text: "Two" }] },
    ]);
    hold = null;
    release();
    await settle();
    expect(e.snapshot().typed).toEqual({});
    expect(e.snapshot().saving).toBe(false);
    expect(version).toBe(4);
  });

  it("does not lose a move to a refused word", async () => {
    const e = editor();
    e.type("headline", "Refused");
    e.move("headline", 0.3, 0.3, 400);
    refusals = [null, new ApiError("AD_WORDS_TOO_LONG", "long", 422)];
    e.flushNow();
    await settle();
    expect(sent[0]!.op).toMatchObject({ op: "part.move" });
    expect(version).toBe(2);
  });

  it("undoes the last edit in order before keeping only the last of each", async () => {
    let release = () => {};
    hold = new Promise<void>((r) => (release = r));
    const e = editor();
    e.act({ op: "words.colour", part: "offer", paletteKey: "primary" });
    await settle();
    e.move("headline", 0.1, 0.1);
    e.move("offer", 0.5, 0.5);
    e.move("headline", 0.2, 0.2);
    e.act({ op: "undo" });
    e.flushNow();
    await settle();
    expect(sent[1]!.op).toEqual([
      { op: "part.move", part: "headline", x: 0.1, y: 0.1 },
      { op: "part.move", part: "offer", x: 0.5, y: 0.5 },
    ]);
    hold = null;
    release();
  });

  it("tries again on the real version when the one in flight failed", async () => {
    let release = () => {};
    hold = new Promise<void>((r) => (release = r));
    refusals = [new ApiError("SERVER", "no", 500)];
    const e = editor();
    e.act({ op: "words.colour", part: "headline", paletteKey: "primary" });
    await settle();
    e.type("headline", "One");
    e.flushNow();
    hold = null;
    release();
    await settle();
    expect(sent.at(-1)).toEqual({ base: 1, op: headline("One") });
    expect(e.snapshot().typed).toEqual({});
  });
});

describe("another headline", () => {
  it("drops what was typed in the headline and its question", async () => {
    refusals = [new ApiError("OFFER_NOT_IN_PLAN", "offer", 422)];
    const e = editor();
    e.type("headline", "20% off");
    await e.flush();
    e.type("headline", "20% off today");
    e.act({ op: "headline.option", index: 1 });
    expect(e.snapshot().typed).toEqual({});
    expect(e.snapshot().notice).toBeNull();
    await new Promise((r) => setTimeout(r, 800));
    expect(sent.map((s) => (s.op as { op: string }).op)).toEqual(["words.set", "headline.option"]);
  });
});

describe("another headline with an offer in it", () => {
  it("asks, and on yes sends the same choice as confirmed", async () => {
    refusals = [new ApiError("OFFER_NOT_IN_PLAN", "confirm it", 422)];
    const e = editor();
    e.act({ op: "headline.option", index: 1 });
    expect(await e.flush()).toBe(false);
    expect(e.snapshot().notice).toMatchObject({ kind: "offer", part: "headline" });
    e.confirmOffer();
    expect(await e.flush()).toBe(true);
    expect(sent.map((s) => s.op)).toEqual([{ op: "headline.option", index: 1 }, { op: "headline.option", index: 1, offerConfirmed: true }]);
    expect(e.snapshot().typed).toEqual({});
  });
});
