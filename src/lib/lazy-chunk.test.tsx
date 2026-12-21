// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import dynamic from "next/dynamic";
import { describe, expect, it, vi } from "vitest";
import { chunkOrNothing, warmChunk } from "@/lib/lazy-chunk";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(node: React.ReactNode) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(node);
  });
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  return el;
}

const Hello = () => <p>widget</p>;

describe("chunkOrNothing", () => {
  it("retries once and then renders nothing, so the page around it survives", async () => {
    const load = vi.fn(async () => {
      throw new Error("ChunkLoadError");
    });
    const Lazy = dynamic(chunkOrNothing(load), { ssr: false });
    const el = await mount(
      <main>
        <h1>shell</h1>
        <Lazy />
      </main>,
    );
    expect(load).toHaveBeenCalledTimes(2);
    expect(el.textContent).toBe("shell");
  });
  it("a second try that works shows the widget", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(Hello);
    const Lazy = dynamic(chunkOrNothing(load), { ssr: false });
    const el = await mount(<Lazy />);
    expect(el.textContent).toBe("widget");
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("warmChunk swallows a failed warm-up", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    warmChunk(() => Promise.reject(new Error("x")));
    await new Promise((r) => setTimeout(r, 10));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
