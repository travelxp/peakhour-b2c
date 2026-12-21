// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ save: null as null | ((v: string) => Promise<void>), puts: [] as string[], putBodies: [] as Array<Record<string, unknown>>, putError: null as unknown, putResult: {} as unknown, postError: null as unknown, score: null as null | { resolve: (v: { qualityScore: number; qualityNotes: string }) => void } }));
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
  useDraftSaver: ({ save }: { save: (v: string) => Promise<void> }) => { h.save = save; return { status: "idle", lastSavedAt: null, lastError: null, saveNow: async () => undefined }; },
}));
vi.mock("@/lib/api/content", () => ({
  getVoiceCards: async () => [],
  rewriteContent: async () => ({}),
  scoreIdea: () => new Promise((resolve) => { h.score = { resolve: resolve as never }; }),
}));
vi.mock("@/lib/api", async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  newActionKey: () => ({}),
  api: { put: async (_p: string, b: { html: string }) => { h.puts.push(b.html); h.putBodies.push(b); if (h.putError) throw h.putError; return h.putResult; }, get: async () => ({}), post: async () => { if (h.postError) throw h.postError; return {}; }, streamPost: async () => new Response("") },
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
  Object.assign(h, { save: null, puts: [], putBodies: [], putError: null, putResult: {}, postError: null, score: null });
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
    await render(idea("AB", { subject: "Theirs" }));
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

  it("a save the api refuses (409) shows the banner; Open it waits until the newest has been read", async () => {
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("CHANGED", "Someone else saved changes while you were writing. Open the newest version before you go on.", 409);
    await render(idea("A", { version: 3 }));
    await type("AB");
    await act(async () => { await h.save!("AB").catch(() => undefined); });
    expect(refresh).toHaveBeenCalled();
    const open = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Open it") as HTMLButtonElement;
    expect(open().disabled).toBe(true);
    await render(idea("Theirs", { version: 4 }));
    expect(open().disabled).toBe(false);
    expect(textarea().value).toBe("AB");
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
    h.postError = null;
    await act(async () => { gen().click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(container.textContent).not.toContain("The price of a picture changed.");
  });
});
