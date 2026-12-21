// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import type { PostCheckResult } from "@/lib/api/content";

const h = vi.hoisted(() => ({ check: vi.fn(), rewrite: vi.fn(), cost: vi.fn(), toast: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(h.toast, { success: h.toastSuccess, error: h.toastError, message: h.toast }) }));
vi.mock("@/lib/api/content", () => ({ checkPost: h.check, rewriteContent: h.rewrite }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => h.cost() }));

const { PostCheckCard } = await import("./post-check-card");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const POST = "Six spices, never measured. We measured them.\n\nOne 80 g jar flavours two 1 kg cakes.\n\nTell us how you bake yours.";
const RESULT: PostCheckResult = {
  platform: "linkedin",
  score: 62,
  band: "fair",
  parts: [
    { key: "hook", label: "Hook", score: 70, band: "fair", reasons: [{ ok: true, text: "The opening is a good length." }, { ok: false, text: "Put a specific number near the start." }] },
    { key: "body", label: "Body", score: 55, band: "fair", reasons: [{ ok: false, text: "Say a little more." }] },
    { key: "cta", label: "Call to action", score: 60, band: "fair", reasons: [{ ok: true, text: "It ends with something to do." }] },
  ],
  suggestions: ["Put a specific number near the start.", "Say a little more."],
  chars: POST.length,
  maxChars: 3000,
};

let root: Root;
let host: HTMLDivElement;
let live = "";
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function settle(n = 5) { for (let i = 0; i < n; i++) await flush(); }
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const button = (label: RegExp) => all("button").find((b) => label.test(b.textContent ?? "") || label.test(b.getAttribute("aria-label") ?? ""));
async function click(el: HTMLElement | undefined) {
  expect(el, "element to click").toBeTruthy();
  await act(async () => { el!.click(); });
  await settle();
}
let setBox: (t: string) => void = () => {};
let showCard: (on: boolean) => void = () => {};
/** The session: alive while its page is open. A late rewrite reads the words through it, never from the card. */
let sessionAlive = true;
/** What the session says about the box: its words, or why there is none. */
let boxState: "text" | "gone" | "locked" = "text";
const running = vi.fn();
function Host({ initial, platform = "linkedin", extra }: { initial: string; platform?: string; extra?: { checkText?: string; rewriteBlocked?: string } }) {
  const [text, setText] = useState(initial);
  const [on, setOn] = useState(true);
  useEffect(() => {
    live = text;
    setBox = setText;
    showCard = setOn;
  }, [text]);
  return on ? <PostCheckCard platform={platform} name="LinkedIn" text={text} onApply={setText} liveText={() => (!sessionAlive ? { kind: "left" as const } : boxState === "text" ? { kind: "text" as const, text: live } : { kind: boxState })} onRunning={running} {...extra} /> : null;
}
async function mount(initial = POST, platform = "linkedin", extra?: { checkText?: string; rewriteBlocked?: string }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Host initial={initial} platform={platform} extra={extra} /></QueryClientProvider>); });
  await settle();
}
/** Starts a Shorten and returns the function that finishes it. */
async function startShorten() {
  let resolve!: (v: { text: string; insert: boolean }) => void;
  h.rewrite.mockReturnValue(new Promise((r) => { resolve = r; }));
  await click(button(/^Shorten$/));
  await click(all("button").filter((b) => b.textContent === "Shorten").pop());
  return async (text: string) => { await act(async () => { resolve({ text, insert: false }); }); await settle(); };
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.check.mockReset().mockResolvedValue(RESULT);
  h.rewrite.mockReset();
  h.cost.mockReset().mockReturnValue({ state: "priced", peaks: 25, upTo: false });
  h.toast.mockReset(); h.toastSuccess.mockReset(); h.toastError.mockReset();
  sessionAlive = true;
  boxState = "text";
  running.mockReset();
});
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; });

describe("the post check on Create", () => {
  it("shows the score and the hook, the body and the call to action with their reasons, and the suggested improvements; the check is free", async () => {
    await mount();
    expect(h.check).toHaveBeenCalledWith({ platform: "linkedin", text: POST.trim() });
    const t = host.textContent ?? "";
    expect(t).toContain("62");
    expect(t).toMatch(/Fair/);
    for (const part of ["Hook", "Body", "Call to action"]) expect(t).toContain(part);
    expect(t).toContain("Suggested improvements");
    expect(t).toContain("Put a specific number near the start.");
    expect(t).toMatch(/Free\./);
    expect(h.rewrite).not.toHaveBeenCalled();
  });

  it("offers Improve, Shorten, Expand and Change tone", async () => {
    await mount();
    for (const label of ["Improve", "Shorten", "Expand", "Change tone"]) expect(button(new RegExp(`^${label}$`)), label).toBeTruthy();
  });

  it("says when only the first part of a long post was checked", async () => {
    h.check.mockResolvedValue({ ...RESULT, note: "Checked the first 20,000 characters." });
    await mount();
    expect(host.textContent).toContain("Checked the first 20,000 characters.");
  });

  it("a post too short to check says what to do, and checks nothing", async () => {
    await mount("Short post");
    expect(host.textContent).toMatch(/Write a few more words/);
    expect(h.check).not.toHaveBeenCalled();
    expect((button(/^Shorten$/) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a check that cannot be read is an error with Try again, not an empty card", async () => {
    h.check.mockRejectedValue(new ApiError("SERVER", "The check is down", 500));
    await mount();
    const alert = all('[role="alert"]')[0];
    expect(alert?.textContent).toMatch(/could not be read/);
    expect(alert?.textContent).toMatch(/Your post is safe/);
    expect(button(/Try again/)).toBeTruthy();
  });

  it("a paid action shows its price and asks first: pressing Shorten runs nothing until it is confirmed", async () => {
    await mount();
    await click(button(/^Shorten$/));
    expect(document.body.textContent).toMatch(/Shorten this post\?/);
    expect(document.body.textContent).toMatch(/Costs 25 Peaks/);
    expect(h.rewrite).not.toHaveBeenCalled();
    h.rewrite.mockResolvedValue({ text: "Six spices, never measured. We did.", insert: false });
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    expect(h.rewrite).toHaveBeenCalledWith({ op: "shorten", text: POST, platform: "linkedin" });
  });

  it("with the price unknown the paid action cannot be confirmed", async () => {
    h.cost.mockReturnValue({ state: "unknown" });
    await mount();
    await click(button(/^Expand$/));
    expect(document.body.textContent).toMatch(/price is on your Peaks page/i);
    const confirm = all("button").filter((b) => b.textContent === "Expand").pop() as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
  });

  it("Improve is sent the points the check found; Expand is the lengthen op; Change tone sends the tone picked", async () => {
    await mount();
    h.rewrite.mockResolvedValue({ text: `${POST} And a gift tin.`, insert: false });
    await click(button(/^Improve$/));
    await click(all("button").filter((b) => b.textContent === "Improve").pop());
    expect(h.rewrite).toHaveBeenLastCalledWith({ op: "improve", text: POST, platform: "linkedin", extras: { fixes: RESULT.suggestions } });

    await click(button(/^Expand$/));
    await click(all("button").filter((b) => b.textContent === "Expand").pop());
    expect(h.rewrite.mock.calls.at(-1)![0]).toMatchObject({ op: "lengthen" });

    await click(button(/^Change tone$/));
    await click(button(/^Warmer$/));
    await click(all("button").filter((b) => b.textContent === "Change tone").pop());
    expect(h.rewrite.mock.calls.at(-1)![0]).toMatchObject({ op: "tone", extras: { targetTone: "warmer" } });
  });

  it("rewrites the current version and says so, with the change in numbers and an Undo that puts the old words back", async () => {
    await mount();
    const rewritten = "Six spices. We measured them.";
    h.rewrite.mockResolvedValue({ text: rewritten, insert: false });
    await click(button(/^Shorten$/));
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    expect(live).toBe(rewritten);
    const done = all('[role="status"]').find((n) => /Shortened/.test(n.textContent ?? ""));
    expect(done?.textContent).toMatch(/characters \(\d+% shorter\)/);
    await click(button(/^Undo$/));
    expect(live).toBe(POST);
    expect(all('[role="status"]').some((n) => /Shortened/.test(n.textContent ?? ""))).toBe(false);
  });

  it("words typed while it was written are not overwritten: the rewrite is offered, and Keep mine leaves them", async () => {
    await mount();
    let resolve!: (v: { text: string; insert: boolean }) => void;
    h.rewrite.mockReturnValue(new Promise((r) => { resolve = r; }));
    await click(button(/^Shorten$/));
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    act(() => setBox(`${POST} I kept typing.`));
    await act(async () => { resolve({ text: "Short version.", insert: false }); });
    await settle();
    expect(live).toBe(`${POST} I kept typing.`);
    expect(document.body.textContent).toMatch(/your words were not replaced/);
    await click(button(/Use it instead/));
    expect(live).toBe("Short version.");
    expect(button(/^Undo$/)).toBeTruthy();
  });

  it("a rewrite that gives back the same words says nothing changed", async () => {
    await mount();
    h.rewrite.mockResolvedValue({ text: POST, insert: false });
    await click(button(/^Shorten$/));
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    expect(all('[role="alert"]')[0]?.textContent).toMatch(/same words, so nothing changed/);
    expect(live).toBe(POST);
  });

  it("a rewrite that fails changes nothing and says so", async () => {
    await mount();
    h.rewrite.mockRejectedValue(new ApiError("SKILL_UNAVAILABLE", "Rewrite is not available right now", 503));
    await click(button(/^Shorten$/));
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    expect(all('[role="alert"]')[0]?.textContent).toMatch(/Rewrite is not available right now/);
    expect(live).toBe(POST);
  });

  it("with nothing to fix, Improve is off and says why; the other rewrites stay", async () => {
    h.check.mockResolvedValue({ ...RESULT, score: 94, band: "strong", suggestions: [] });
    await mount();
    expect((button(/^Improve$/) as HTMLButtonElement).disabled).toBe(true);
    expect(host.textContent).toMatch(/Nothing left to fix/);
    expect((button(/^Shorten$/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("is the same card for every channel: the api is told which", async () => {
    for (const platform of ["instagram", "facebook", "x", "threads"]) {
      h.check.mockClear();
      act(() => root.unmount());
      root = createRoot(host);
      await mount(POST, platform);
      expect(h.check).toHaveBeenCalledWith({ platform, text: POST.trim() });
    }
  });

  it("a blog article is not a post: no card", async () => {
    await mount(POST, "wordpress");
    expect(host.textContent).toBe("");
    expect(h.check).not.toHaveBeenCalled();
  });

  it("Undo is offered only while the box still holds the rewrite: typing over it clears the bar, so Undo can never put old words over new ones", async () => {
    await mount();
    h.rewrite.mockResolvedValue({ text: "Six spices. We measured them.", insert: false });
    await click(button(/^Shorten$/));
    await click(all("button").filter((b) => b.textContent === "Shorten").pop());
    expect(button(/^Undo$/)).toBeTruthy();
    await act(async () => setBox("Six spices. We measured them. And then I typed more."));
    await settle();
    expect(button(/^Undo$/)).toBeFalsy();
    expect(all('[role="status"]').some((n) => /Shortened/.test(n.textContent ?? ""))).toBe(false);
    expect(live).toBe("Six spices. We measured them. And then I typed more.");
  });

  describe("a rewrite that finishes after the card was left", () => {
    it("the same page, words unchanged: applied from the session's live words, with an Undo that only works while the words are still the rewrite's", async () => {
      await mount();
      const finish = await startShorten();
      await act(async () => showCard(false));
      await finish("Six spices.");
      expect(live).toBe("Six spices.");
      const call = h.toastSuccess.mock.calls[0]!;
      expect(call[0]).toMatch(/Shortened your LinkedIn post/);
      // typed since: Undo does nothing
      await act(async () => setBox("Six spices. Typed since."));
      await act(async () => call[1].action.onClick());
      expect(live).toBe("Six spices. Typed since.");
      expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/has changed since, so Undo was not applied/));
      // untouched: Undo puts the old words back
      await act(async () => setBox("Six spices."));
      await act(async () => call[1].action.onClick());
      expect(live).toBe(POST);
    });

    it("the same page, words typed meanwhile: not applied, and said so (read from the session, not a copy)", async () => {
      await mount();
      const finish = await startShorten();
      await act(async () => showCard(false));
      await act(async () => setBox(`${POST} Typed while away.`));
      await finish("Six spices.");
      expect(live).toBe(`${POST} Typed while away.`);
      expect(h.toastSuccess).not.toHaveBeenCalled();
      expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/the words had changed, so it was not applied/));
    });

    it("the page was left: the text is not lost; a Copy action hands it over and the toast says it was not placed", async () => {
      await mount();
      const finish = await startShorten();
      sessionAlive = false;
      await act(async () => root.unmount());
      root = createRoot(host);
      const write = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });
      await finish("Six spices. Short.");
      const call = h.toast.mock.calls[0]!;
      expect(call[0]).toBe("Your shortened post is ready.");
      expect(call[1].description).toMatch(/not placed.*because you left the page/);
      expect(call[1].action.label).toBe("Copy");
      await act(async () => call[1].action.onClick());
      expect(write).toHaveBeenCalledWith("Six spices. Short.");
    });

    it("Copy that the browser refuses shows the words to copy by hand, never loses them", async () => {
      await mount();
      const finish = await startShorten();
      sessionAlive = false;
      await act(async () => root.unmount());
      root = createRoot(host);
      Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
      const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
      await finish("Six spices. Short.");
      await act(async () => h.toast.mock.calls[0]![1].action.onClick());
      expect(prompt).toHaveBeenCalledWith(expect.any(String), "Six spices. Short.");
      prompt.mockRestore();
    });

    it("the version was removed, or scheduled meanwhile: never applied, and the toast says which, with Copy", async () => {
      for (const [state, said] of [["gone", /that version was removed/], ["locked", /scheduled or published/]] as const) {
        h.toast.mockReset();
        h.toastSuccess.mockReset();
        await mount();
        const finish = await startShorten();
        await act(async () => showCard(false));
        boxState = state;
        await finish("Six spices.");
        expect(live).toBe(POST);
        expect(h.toastSuccess).not.toHaveBeenCalled();
        expect(h.toast.mock.calls[0]![1].description).toMatch(said);
        expect(h.toast.mock.calls[0]![1].action.label).toBe("Copy");
        act(() => root.unmount());
        root = createRoot(host);
        boxState = "text";
      }
    });

    it("a rewrite equal to what was sent is 'same' in the toast too", async () => {
      await mount();
      const finish = await startShorten();
      await act(async () => showCard(false));
      await finish(POST);
      expect(h.toast).toHaveBeenCalledWith(expect.stringMatching(/gave back the same words/));
      expect(h.toastSuccess).not.toHaveBeenCalled();
    });
  });

  it("a rewrite equal to what was sent is 'same' even when the box was typed in meanwhile", async () => {
    await mount();
    const finish = await startShorten();
    await act(async () => setBox(`${POST} More.`));
    await finish(POST);
    expect(all('[role="alert"]')[0]?.textContent).toMatch(/same words, so nothing changed/);
    expect(live).toBe(`${POST} More.`);
  });

  it("an X thread is checked as a whole, and its rewrites are off with the reason said", async () => {
    const joined = `${POST}\n\nPart two of the thread, with words.`;
    await mount(POST, "x", { checkText: joined, rewriteBlocked: "This is a thread of several posts. Edit each part yourself; rewrites work on a single post." });
    expect(h.check).toHaveBeenCalledWith({ platform: "x", text: joined });
    expect(host.textContent).toMatch(/thread of several posts/);
    for (const label of ["Improve", "Shorten", "Expand", "Change tone"]) expect(button(new RegExp(`^${label}$`)) as HTMLButtonElement | undefined).toSatisfy((b: HTMLButtonElement | undefined) => !b || b.closest("[hidden]") !== null);
  });

  it("tells the page while a rewrite runs, so Schedule and Post wait, and when it ends", async () => {
    await mount();
    const finish = await startShorten();
    expect(running).toHaveBeenLastCalledWith(true);
    await finish("Six spices.");
    expect(running).toHaveBeenLastCalledWith(false);
  });

  it("the price box closes when its action goes off, and its confirm is off whenever the trigger is", async () => {
    await mount();
    await click(button(/^Shorten$/));
    expect(document.body.textContent).toMatch(/Shorten this post\?/);
    // the rewrite is blocked meanwhile (e.g. another rewrite is running): the box must not stay open with a live confirm
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><Host initial={POST} platform="linkedin" extra={{ rewriteBlocked: "Blocked." }} /></QueryClientProvider>); });
    await settle();
    expect(document.body.textContent).not.toMatch(/Shorten this post\?/);
  });
});
