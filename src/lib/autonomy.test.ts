import { describe, expect, it } from "vitest";
import {
  canRaiseAutonomy, mayAct, commerceToDial, dialToCommerce, growthToDial, isRaise, parseAmountText, parseCount, parsePercent, raisesToOwn, stopLines, stopStatus, stopSummary, cancelledSentence, channelsSetBackSentence,
} from "./autonomy";

describe("dial mapping", () => {
  it("maps commerce levels both ways", () => {
    for (const l of ["observe", "recommend", "approve", "autonomous"] as const) expect(dialToCommerce(commerceToDial(l))).toBe(l);
    expect(commerceToDial("approve")).toBe("ask");
  });
  it("shows growth levels: 0 watch, 1 ask, 2 and 3 on its own", () => {
    expect([0, 1, 2, 3].map((l) => growthToDial(l as 0 | 1 | 2 | 3))).toEqual(["watch", "ask", "own", "own"]);
  });
  it("a raise is any step up; only the step to On its own is the confirmed one", () => {
    expect(isRaise("suggest", "ask")).toBe(true);
    expect(isRaise("own", "ask")).toBe(false);
    expect(raisesToOwn("ask", "own")).toBe(true);
    expect(raisesToOwn("own", "own")).toBe(false);
    expect(raisesToOwn("watch", "ask")).toBe(false);
  });
  it("only an owner or admin may raise", () => {
    expect(canRaiseAutonomy("owner")).toBe(true);
    expect(canRaiseAutonomy("admin")).toBe(true);
    expect(canRaiseAutonomy("editor")).toBe(false);
    expect(canRaiseAutonomy(null)).toBe(false);
  });
});

describe("limit parsing", () => {
  it("percent is 0 to 100", () => {
    expect(parsePercent("20%")).toBe(20);
    expect(parsePercent("101")).toBeNull();
    expect(parsePercent("abc")).toBeNull();
  });
  it("counts are whole numbers", () => {
    expect(parseCount("10")).toBe(10);
    expect(parseCount("1.5")).toBeNull();
    expect(parseCount("1001")).toBeNull();
  });
  it("amounts take commas and refuse zero", () => {
    expect(parseAmountText("70,000")).toBe(70000);
    expect(parseAmountText("0")).toBeNull();
  });
});

describe("Emergency stop", () => {
  const all = { adPlatforms: ["Instagram", "Google"], commerce: true, assistant: true, contentJobs: ["Weekly plan"] };
  it("lists exactly the parts that can be read, with names", () => {
    const lines = stopLines(all);
    expect(lines.map((l) => l.agent)).toEqual(["growth", "commerce", "assistant", "content"]);
    expect(lines[0].text).toContain("Instagram and Google");
    expect(lines[3].text).toContain("Weekly plan is turned off");
  });
  it("leaves out Commerce and the assistant when they could not be read", () => {
    const lines = stopLines({ adPlatforms: null, commerce: false, assistant: false, contentJobs: [] });
    expect(lines.map((l) => l.agent)).toEqual(["growth", "content"]);
    expect(lines[1].text).toContain("no job is on");
    expect(lines[1].text).toContain("Posts Peakhour scheduled by itself that have not gone out yet are cancelled");
  });
  it("never says stopped when a part failed", () => {
    expect(stopSummary([{ part: "growth", ok: true }, { part: "commerce", ok: false }]).tone).toBe("partial");
    expect(stopSummary([{ part: "growth", ok: false }]).tone).toBe("failed");
    expect(stopSummary([{ part: "growth", ok: true }]).tone).toBe("ok");
  });
  it("says which channels were set back to Ask me first (only a part that stopped, and only when some were on Post by itself)", () => {
    const t = stopSummary([{ part: "growth", ok: true }, { part: "content", ok: true, cancelled: 2, channelsSetToAsk: 2 }]).text;
    expect(t).toContain("2 posts Peakhour had scheduled by itself were cancelled. 2 channels were set back to Ask me first.");
    expect(stopSummary([{ part: "content", ok: true, cancelled: 0, channelsSetToAsk: 1 }]).text).toContain("1 channel was set back to Ask me first.");
    expect(stopSummary([{ part: "content", ok: true, cancelled: 0, channelsSetToAsk: 0 }]).text).not.toContain("Ask me first");
    expect(stopSummary([{ part: "content", ok: false, channelsSetToAsk: 3 }]).text).not.toContain("Ask me first");
    expect(channelsSetBackSentence(undefined)).toBe("");
    expect(stopLines({ adPlatforms: null, commerce: false, assistant: false, contentJobs: [] }).at(-1)!.text).toContain("goes back to Ask me first");
  });
  it("names how many posts Peakhour had scheduled by itself were cancelled (and counts only a part that stopped)", () => {
    expect(stopSummary([{ part: "growth", ok: true }, { part: "content", ok: true, cancelled: 3 }]).text).toContain("3 posts Peakhour had scheduled by itself were cancelled.");
    expect(stopSummary([{ part: "content", ok: true, cancelled: 1 }]).text).toContain("1 post Peakhour had scheduled by itself was cancelled.");
    expect(stopSummary([{ part: "content", ok: true, cancelled: 0 }]).text).not.toContain("cancelled");
    expect(stopSummary([{ part: "growth", ok: true }, { part: "content", ok: false, cancelled: 4 }]).text).not.toContain("cancelled");
    expect(cancelledSentence(undefined)).toBe("");
  });
  it("status words", () => {
    expect(stopStatus({ adsHalted: false, killSwitch: false, aiPaused: false }).title).toBe("Everything is running");
    expect(stopStatus({ adsHalted: true, killSwitch: false, aiPaused: true }).title).toBe("Partly stopped");
    expect(stopStatus({ adsHalted: true, killSwitch: true, aiPaused: true }).title).toBe("Everything is stopped");
    expect(stopStatus({ adsHalted: null, killSwitch: null, aiPaused: null }).title).toBe("Status unknown");
  });
});

describe("mayAct (C5)", () => {
  it("admin-gated: a viewer or editor may not; an admin or owner may", () => {
    expect(mayAct("viewer", "admin")).toBe(false);
    expect(mayAct("editor", "admin")).toBe(false);
    expect(mayAct("admin", "admin")).toBe(true);
    expect(mayAct("owner", "admin")).toBe(true);
  });
  it("editor-gated: a viewer may not; an editor and above may", () => {
    expect(mayAct("viewer", "editor")).toBe(false);
    expect(mayAct("editor", "editor")).toBe(true);
  });
  it("an unknown role is not blocked (the api still refuses with a sentence); an unrecognised one is", () => {
    expect(mayAct(null, "admin")).toBe(true);
    expect(mayAct(undefined, "editor")).toBe(true);
    expect(mayAct("stranger", "editor")).toBe(false);
  });
});
