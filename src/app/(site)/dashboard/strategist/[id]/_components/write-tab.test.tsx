// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import * as React from "react";

const h = vi.hoisted(() => ({ save: null as null | ((v: string) => Promise<void>), puts: [] as string[], resets: 0, streamFail: false, putGate: null as null | Promise<void>, debounce: 0, signals: [] as Array<AbortSignal | undefined>, putBodies: [] as Array<Record<string, unknown>>, putError: null as unknown, putResult: {} as unknown, postError: null as unknown, postResult: {} as unknown, streamData: { ok: true } as unknown, score: null as null | { resolve: (v: { qualityScore: number; qualityNotes: string }) => void } }));
vi.mock("sonner", () => ({ toast: { error: () => undefined, success: () => undefined } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/hooks/use-peaks-quote", () => ({ usePeaksQuote: () => ({ data: undefined }), quoteTokenFor: () => ({}) }));
vi.mock("@/hooks/use-audience-plan", () => ({ chargedTaskRefusal: () => null, toastChargedRefusal: () => undefined }));
vi.mock("@/components/audience/discover-audiences-dialog", () => ({ PriceLine: () => null }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCost: () => null, ActionCostShort: () => null }));
vi.mock("@/components/drive/drive-picker", () => ({ DrivePicker: () => null }));
vi.mock("@/components/drive/save-to-drive", () => ({ SaveToDriveButton: () => null }));
vi.mock("@/components/composer", () => ({
  ComposerShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AiComposeToolbar: () => null,
  EmojiPickerTrigger: () => null,
  DraftSaver: () => null,
  // the saver is driven by the test: it hands over the save the page gave it
  // `h.debounce` (ms, 0 = off) makes the mock wait like the real saver: a changed value is saved after it, and reset() cancels the wait
  useDraftSaver: ({ value, save }: { value: string | null; save: (v: string, s: AbortSignal) => Promise<void> }) => {
    h.save = save as never;
    const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const saveRef = React.useRef(save);
    saveRef.current = save;
    React.useEffect(() => {
      if (!h.debounce || value == null) return;
      timer.current = setTimeout(() => { void saveRef.current(value, new AbortController().signal).catch(() => undefined); }, h.debounce);
      return () => { if (timer.current) clearTimeout(timer.current); };
    }, [value]);
    return { status: "idle", lastSavedAt: null, lastError: null, saveNow: async () => undefined, reset: () => { h.resets++; if (timer.current) clearTimeout(timer.current); } };
  },
}));
vi.mock("@/lib/api/content", () => ({
  getVoiceCards: async () => [],
  rewriteContent: async () => ({}),
  scoreIdea: () => new Promise((resolve) => { h.score = { resolve: resolve as never }; }),
}));
vi.mock("@/lib/api", async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  newActionKey: () => ({}),
  api: { put: async (_p: string, b: { html: string }, o?: { signal?: AbortSignal }) => { h.signals.push(o?.signal); if (h.putGate && !h.putError) await h.putGate; h.puts.push(b.html); h.putBodies.push(b); if (h.putError) throw h.putError; return h.putResult; }, get: async () => ({}), post: async () => { if (h.postError) throw h.postError; return h.postResult; }, streamPost: async () => { if (h.streamFail) throw new Error("boom"); return new Response(`event: complete\ndata: ${JSON.stringify(h.streamData)}\n\n`, { headers: { "content-type": "text/event-stream" } }); } },
}));

const { WriteTab } = await import("./write-tab");

let root: Root;
let container: HTMLDivElement;
let qc: QueryClient;
const idea = (html: string, extra: Record<string, unknown> = {}) => ({ _id: "i", title: "T", status: "writing", brief: { title: "b" }, content: { html, subject: "S", wordCount: 1, version: 1, ...extra } }) as never;
const refresh = vi.fn();
const render = async (i: unknown) => {
  await act(async () => { root.render(<QueryClientProvider client={qc}><WriteTab idea={i as never} ideaId="i" onRefresh={refresh} /></QueryClientProvider>); });
};
const textarea = () => container.querySelector("textarea") as HTMLTextAreaElement;
const type = async (v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea(), v);
    textarea().dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  qc = new QueryClient();
  Object.assign(h, { debounce: 0, signals: [], save: null, resets: 0, streamFail: false, putGate: null, puts: [], putBodies: [], putError: null, putResult: {}, postError: null, postResult: {}, streamData: { ok: true }, score: null });
  refresh.mockClear();
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("the draft while the page reads the idea again", () => {
  it("words typed after an auto-save started survive the read that brings back the saved text", async () => {
    await render(idea("A"));
    await type("AB");
    // the auto-save of "AB" lands, and the person keeps typing
    await act(async () => { await h.save!("AB"); });
    await type("ABC");
    // the page reads the idea again: the server holds "AB"
    await render(idea("AB"));
    expect(textarea().value).toBe("ABC");
  });

  it("someone else's edit (a different text from the server) still comes in", async () => {
    await render(idea("A"));
    await render(idea("A, by someone else"));
    expect(textarea().value).toBe("A, by someone else");
  });

  it("the writing check puts only the score in the cache: no re-read, and words typed during the check stay", async () => {
    qc.setQueryData(["idea-detail", "i"], idea("A"));
    await render(idea("A"));
    const check = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Check the writing"))!;
    await act(async () => { check.click(); });
    await type("A typed during the check");
    await act(async () => { h.score!.resolve({ qualityScore: 8, qualityNotes: "Strong opening." }); });
    expect(refresh).not.toHaveBeenCalled();
    expect(textarea().value).toBe("A typed during the check");
    const cached = qc.getQueryData(["idea-detail", "i"]) as { content: { html: string; qualityScore: number; qualityNotes: string } };
    expect(cached.content).toMatchObject({ html: "A", qualityScore: 8, qualityNotes: "Strong opening." });
  });

  it("the subject follows the body's rule: typed after a save it survives the read that brings the saved subject back; someone else's subject still comes in", async () => {
    await render(idea("A"));
    const subj = () => container.querySelector("input[placeholder^='Email subject']") as HTMLInputElement;
    const setSubject = async (v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(subj(), v); subj().dispatchEvent(new Event("input", { bubbles: true })); }); };
    await setSubject("Subject two");
    await type("AB");
    await act(async () => { await h.save!("AB"); });
    await setSubject("Subject three");
    await render(idea("AB", { subject: "Subject two" }));
    expect(subj().value).toBe("Subject three");
    expect(textarea().value).toBe("AB");
    // someone else's subject while this person holds words of their own: held back, taken in only by Open it
    await render(idea("AB", { subject: "Theirs", version: 9 }));
    expect(subj().value).toBe("Subject three");
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement).click(); });
    expect(subj().value).toBe("Theirs");
  });

  it("a read that lands while a save is still in flight, carrying the text being saved, is this editor's own and replaces nothing", async () => {
    await render(idea("A"));
    await type("AB");
    let release!: () => void;
    const api = (await import("@/lib/api")).api as unknown as { put: (p: string, b: { html: string }) => Promise<unknown> };
    const real = api.put;
    api.put = async (p, b) => { await new Promise<void>((r) => { release = r; }); return real(p, b); };
    let saving!: Promise<void>;
    await act(async () => { saving = h.save!("AB"); });
    await type("ABC");
    // the page reads the idea while the save is on its way: it already holds "AB"
    await render(idea("AB"));
    expect(textarea().value).toBe("ABC");
    await act(async () => { release(); await saving; });
    api.put = real;
    expect(textarea().value).toBe("ABC");
  });

  it("a save names the draft's version it read, and the next one names the one the last answered", async () => {
    h.putResult = { version: 8 };
    await render(idea("A", { version: 7 }));
    await type("AB");
    await act(async () => { await h.save!("AB"); });
    await type("ABC");
    await act(async () => { await h.save!("ABC"); });
    expect(h.putBodies.map((b) => b.version)).toEqual([7, 8]);
  });

  it("someone else's draft arriving while words are typed here is held back with a banner; Open it takes it in and the next save names its version", async () => {
    await render(idea("A", { version: 3 }));
    await type("A, my words");
    await render(idea("A, by someone else", { version: 4 }));
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    expect(textarea().value).toBe("A, my words");
    const open = [...container.querySelectorAll("button")].find((b) => b.textContent === "Open it")!;
    await act(async () => { open.click(); });
    expect(textarea().value).toBe("A, by someone else");
    expect(container.textContent).not.toContain("Someone else saved changes");
    h.putResult = { version: 5 };
    await type("A, by someone else, plus mine");
    await act(async () => { await h.save!("A, by someone else, plus mine"); });
    expect(h.putBodies.at(-1)?.version).toBe(4);
  });

  it("a save the api refuses (409) shows the banner; Open it takes in the newest draft and its version, and forgets the failed save", async () => {
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("CHANGED", "Someone else saved changes while you were writing. Open the newest version before you go on.", 409);
    await render(idea("A", { version: 3 }));
    await type("AB");
    await act(async () => { await h.save!("AB").catch(() => undefined); });
    expect(refresh).toHaveBeenCalled();
    await render(idea("Theirs", { version: 4 }));
    expect(textarea().value).toBe("AB");
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    const open = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement;
    expect(open().disabled).toBe(false);
    await act(async () => { open().click(); });
    expect(textarea().value).toBe("Theirs");
    expect(h.resets).toBe(1);
    h.putError = null;
    await type("Theirs plus");
    await act(async () => { await h.save!("Theirs plus"); });
    expect(h.putBodies.at(-1)?.version).toBe(4);
  });

  it("a banner about nothing any more goes: the newest read matches what the box last agreed with", async () => {
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("CHANGED", "Someone else saved changes while you were writing. Open the newest version before you go on.", 409);
    await render(idea("A", { version: 3 }));
    await type("AB");
    await act(async () => { await h.save!("AB").catch(() => undefined); });
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    // the read comes back with the text this box last agreed with (only the version moved)
    await render(idea("A", { version: 4 }));
    expect(container.textContent).not.toContain("Someone else saved changes while you were writing.");
    expect(textarea().value).toBe("AB");
  });

  it("when the draft moved on (the api's own code), the page says where it went, not that someone else saved", async () => {
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("DRAFT_MOVED", "This draft moved to approved while you were writing. Reload to see where it is.", 409);
    await render(idea("A", { version: 3 }));
    await type("AB");
    await act(async () => { await h.save!("AB").catch(() => undefined); });
    expect(container.textContent).toContain("This draft moved to approved while you were writing.");
    expect(container.textContent).not.toContain("Someone else saved changes");
  });

  it("saves go one at a time: the second waits for the first and names the version the first one gave", async () => {
    h.putResult = { version: 4 };
    let release!: () => void;
    h.putGate = new Promise<void>((r) => { release = r; });
    await render(idea("A", { version: 3 }));
    await type("AB");
    let first!: Promise<void>, second!: Promise<void>;
    await act(async () => { first = h.save!("AB"); second = h.save!("ABC"); });
    expect(h.putBodies).toHaveLength(0);
    await act(async () => { release(); await first; await second; });
    expect(h.putBodies.map((b) => b.version)).toEqual([3, 4]);
  });

  it("the subject is held back like the body: typed words keep the box, a newer subject waits for Open it", async () => {
    await render(idea("A", { version: 3 }));
    const subj = () => container.querySelector("input[placeholder^='Email subject']") as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(subj(), "My subject"); subj().dispatchEvent(new Event("input", { bubbles: true })); });
    await render(idea("A", { version: 4, subject: "Their subject" }));
    expect(subj().value).toBe("My subject");
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement).click(); });
    expect(subj().value).toBe("Their subject");
  });

  it("a regenerated draft at a higher version while words are typed is held back; Open it takes it in at that version", async () => {
    await render(idea("A", { version: 3 }));
    await type("A, my words");
    await render(idea("Regenerated", { version: 9 }));
    expect(textarea().value).toBe("A, my words");
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement).click(); });
    expect(textarea().value).toBe("Regenerated");
    await type("Regenerated plus");
    await act(async () => { await h.save!("Regenerated plus"); });
    expect(h.putBodies.at(-1)?.version).toBe(9);
  });

  it("a draft the person just asked Peakhour to write replaces the box once; the next newer one is held back again", async () => {
    h.streamData = { content: { html: "Fresh draft", subject: "S", wordCount: 2, version: 4 } };
    await render(idea("A", { version: 3 }));
    await type("A, my words");
    const regen = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Regenerate"))!;
    await act(async () => { regen.click(); await new Promise((r) => setTimeout(r, 30)); });
    // the generated draft is in the box before the page has read the idea again
    expect(textarea().value).toBe("Fresh draft");
    await render(idea("Fresh draft", { version: 4 }));
    expect(textarea().value).toBe("Fresh draft");
    expect(container.textContent).not.toContain("Someone else saved");
    await type("Fresh draft, mine");
    await render(idea("Another", { version: 5 }));
    expect(textarea().value).toBe("Fresh draft, mine");
    expect(container.textContent).toContain("Someone else saved");
  });

  it("a failed generation does not leave the box open to the next newer draft", async () => {
    h.streamFail = true;
    await render(idea("A", { version: 3 }));
    const regen = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Regenerate"))!;
    await act(async () => { regen.click(); await new Promise((r) => setTimeout(r, 30)); });
    await type("A, my words");
    await render(idea("Theirs", { version: 4 }));
    expect(textarea().value).toBe("A, my words");
  });

  it("the price of a picture changed: a banner says so and that nothing was charged; the next press clears it", async () => {
    const lib = await import("@/lib/api");
    h.postError = new lib.ApiError("QUOTE_NOT_HONOURED", "The price moved.", 409);
    await render(idea("A", { version: 1, textFinalizedAt: "2026-12-01T00:00:00Z", imagePlaceholders: [{ description: "A jar", status: "pending" }] }));
    const gen = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Generate") && !b.textContent.includes("AI")) as HTMLButtonElement;
    await act(async () => { gen().click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(container.textContent).toContain("The price of a picture changed.");
    expect(container.textContent).toContain("You were not charged.");
    expect(container.textContent).toContain("The price moved.");
    h.postError = null;
    await act(async () => { gen().click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(container.textContent).not.toContain("The price of a picture changed.");
  });

  it("a picture made by the api carries its version forward: the next save names it and is not refused by that very write", async () => {
    h.postResult = { placeholder: { description: "A jar", status: "generated" }, index: 0, version: 9 };
    await render(idea("A", { version: 1, textFinalizedAt: "2026-12-01T00:00:00Z", imagePlaceholders: [{ description: "A jar", status: "pending" }] }));
    const gen = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Generate") && !b.textContent.includes("AI")) as HTMLButtonElement;
    await act(async () => { gen.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    // before the page has read the idea again
    await type("A, mine");
    await act(async () => { await h.save!("A, mine"); });
    expect(h.putBodies.at(-1)).toMatchObject({ html: "A, mine", version: 9 });
  });

  it("a draft the api just wrote carries its version forward: a save before the read lands names it", async () => {
    h.streamData = { content: { html: "Fresh", subject: "S", wordCount: 1, version: 12 } };
    await render(idea("A", { version: 3 }));
    const regen = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Regenerate"))!;
    await act(async () => { regen.click(); await new Promise((r) => setTimeout(r, 30)); });
    await type("A, mine");
    await act(async () => { await h.save!("A, mine"); });
    expect(h.putBodies.at(-1)).toMatchObject({ version: 12 });
  });

  it("typing, Regenerate within the debounce, complete: the generated draft survives and the old text is never saved over it", async () => {
    h.debounce = 150;
    h.streamData = { content: { html: "Generated", subject: "GS", wordCount: 1, version: 8 } };
    await render(idea("A", { version: 3 }));
    await type("A, my words");
    const regen = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Regenerate"))!;
    await act(async () => { regen.click(); await new Promise((r) => setTimeout(r, 30)); });
    expect(h.resets).toBeGreaterThan(0);
    expect(textarea().value).toBe("Generated");
    // well past the debounce: nothing saved the old words
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(h.puts).toEqual([]);
    expect(textarea().value).toBe("Generated");
    // and the read that brings the generated draft back changes nothing; the next save names the generated version
    await render(idea("Generated", { version: 8, subject: "GS" }));
    expect(textarea().value).toBe("Generated");
    await type("Generated plus");
    await act(async () => { await h.save!("Generated plus"); });
    expect(h.putBodies.at(-1)).toMatchObject({ html: "Generated plus", version: 8 });
  });

  it("a version whose text this box does not hold is not followed: words typed here are kept with the banner, and a save still names the old version", async () => {
    await render(idea("A <b>x</b>", { version: 3 }));
    await type("A <b>x</b> my words");
    // a cut by the facts card brings a higher version with other text
    await render(idea("A", { version: 4 }));
    expect(textarea().value).toBe("A <b>x</b> my words");
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    await act(async () => { await h.save!("A <b>x</b> my words").catch(() => undefined); });
    expect(h.putBodies.at(-1)?.version).toBe(3);
  });

  it("the same under StrictMode (a replayed render decides the same): held back, version not followed", async () => {
    await act(async () => { root.render(<StrictMode><QueryClientProvider client={qc}><WriteTab idea={idea("A <b>x</b>", { version: 3 })} ideaId="i" onRefresh={refresh} /></QueryClientProvider></StrictMode>); });
    await type("A <b>x</b> my words");
    await act(async () => { root.render(<StrictMode><QueryClientProvider client={qc}><WriteTab idea={idea("A", { version: 4 })} ideaId="i" onRefresh={refresh} /></QueryClientProvider></StrictMode>); });
    expect(textarea().value).toBe("A <b>x</b> my words");
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    await act(async () => { await h.save!("A <b>x</b> my words").catch(() => undefined); });
    expect(h.putBodies.at(-1)?.version).toBe(3);
  });

  it("Open it stays off after a refused save until a read NEWER than the one it was refused over arrives", async () => {
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("CHANGED", "Someone else saved changes while you were writing. Open the newest version before you go on.", 409);
    await render(idea("A", { version: 3 }));
    await type("AB");
    await act(async () => { await h.save!("AB").catch(() => undefined); });
    const open = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement;
    expect(container.textContent).toContain("Someone else saved changes while you were writing.");
    // the page has not read anything newer yet (the refetch is on its way): nothing to open
    expect(open().disabled).toBe(true);
    await render(idea("Theirs", { version: 4 }));
    expect(open().disabled).toBe(false);
  });

  it("finalize and placeholder writes send the version and carry the answer", async () => {
    h.putResult = { version: 7 };
    await render(idea("A", { version: 3, imagePlaceholders: [{ description: "A jar", status: "pending" }] }));
    const fin = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Finalize text")) as HTMLButtonElement;
    await act(async () => { fin.click(); await new Promise((r) => setTimeout(r, 30)); });
    expect(h.putBodies.at(-1)).toMatchObject({ version: 3 });
    expect(h.putBodies.at(-1)).toHaveProperty("textFinalizedAt");
    await type("A, mine");
    await act(async () => { await h.save!("A, mine"); });
    expect(h.putBodies.at(-1)).toMatchObject({ html: "A, mine", version: 7 });
  });

  it("a save sent before Open it is answered after it: that answer changes nothing (the box holds the newer draft's version)", async () => {
    let release!: () => void;
    h.putGate = new Promise<void>((r) => { release = r; });
    h.putResult = { version: 4 };
    h.debounce = 150;
    await render(idea("A", { version: 3 }));
    await type("AB");
    let saving!: Promise<void>;
    await act(async () => { saving = h.save!("AB"); await new Promise((r) => setTimeout(r, 10)); });
    await render(idea("Theirs", { version: 9 }));
    await act(async () => { ([...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement).click(); });
    expect(textarea().value).toBe("Theirs");
    await act(async () => { release(); await saving.catch(() => undefined); });
    h.putGate = null;
    // still the opened draft's words and version, and the opened text is not taken for typed words and saved back
    expect(textarea().value).toBe("Theirs");
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(h.puts).toEqual(["AB"]);
    await type("Theirs plus");
    await act(async () => { await h.save!("Theirs plus"); });
    expect(h.putBodies.at(-1)).toMatchObject({ html: "Theirs plus", version: 9 });
    expect(container.textContent).not.toContain("Someone else saved");
  });
});
