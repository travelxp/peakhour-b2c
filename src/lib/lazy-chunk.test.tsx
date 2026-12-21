// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import dynamic from "next/dynamic";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));
const { ChunkFailedDialog, chunkOr, chunkOrNothing, isChunkLoadError, warmChunk } = await import("@/lib/lazy-chunk");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(node: React.ReactNode) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(node);
  });
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  return { el, root };
}
const chunkError = () => Object.assign(new Error("Failed to load chunk /_next/static/chunks/x.js"), { name: "ChunkLoadError" });
const Hello = () => <p>widget</p>;

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  toastError.mockClear();
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => logged.mockRestore());

describe("isChunkLoadError", () => {
  it("recognises chunk-load failures and nothing else", () => {
    expect(isChunkLoadError(chunkError())).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 12 failed"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: /x.js"))).toBe(true);
    expect(isChunkLoadError(new Error("x is not a function"))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe("chunkOr", () => {
  it("a chunk-load failure renders nothing for a passive widget, logs it, and the page survives", async () => {
    const load = vi.fn(async () => { throw chunkError(); });
    const Lazy = dynamic(chunkOrNothing(load), { ssr: false });
    const { el } = await mount(<main><h1>shell</h1><Lazy /></main>);
    expect(load).toHaveBeenCalledTimes(1);
    expect(el.textContent).toBe("shell");
    expect(logged).toHaveBeenCalled();
  });
  it("any other error is logged and rethrown, not swallowed", async () => {
    const boom = new Error("module threw on import");
    await expect(chunkOr(async () => { throw boom; }, null)()).rejects.toBe(boom);
    expect(logged).toHaveBeenCalledWith(expect.any(String), boom);
  });
  it("a click-opened widget gets its fallback on a chunk-load failure", async () => {
    const Fallback = () => <p>fallback</p>;
    const Lazy = dynamic(chunkOr(async () => { throw chunkError(); }, Fallback), { ssr: false });
    const { el } = await mount(<Lazy />);
    expect(el.textContent).toBe("fallback");
  });
});

describe("ChunkFailedDialog", () => {
  it("when asked to open, says so with a Reload action and closes itself", async () => {
    const onOpenChange = vi.fn();
    const { root } = await mount(<ChunkFailedDialog open={false} onOpenChange={onOpenChange} />);
    expect(toastError).not.toHaveBeenCalled();
    await act(async () => { root.render(<ChunkFailedDialog open onOpenChange={onOpenChange} />); });
    expect(toastError).toHaveBeenCalledWith("Couldn't open this. Reload the page.", expect.objectContaining({ action: expect.objectContaining({ label: "Reload" }) }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("warmChunk", () => {
  it("logs a failed warm-up instead of leaking a rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    warmChunk(() => Promise.reject(new Error("x")));
    await new Promise((r) => setTimeout(r, 10));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalled();
  });
  it("works for a chunk that loads", () => {
    expect(() => warmChunk(async () => Hello)).not.toThrow();
  });
});
