// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

/** A deploy under an open tab: the sheet's file is gone. The screen stays, and the press says so. */
const toasts = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: toasts.error }) }));
vi.mock("@/components/studio/make-final-sheet", () => ({
  get MakeFinalSheet(): never {
    throw Object.assign(new Error("Loading chunk 1 failed"), { name: "ChunkLoadError" });
  },
}));

const { MakeFinalSheet } = await import("./make-final");

describe("the Make final sheet's file does not load", () => {
  it("leaves the screen, says so and closes", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const onOpenChange = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <>
          <p>The screen</p>
          <MakeFinalSheet open onOpenChange={onOpenChange} items={[]} onNotReleased={() => {}} />
        </>,
      ),
    );
    for (let i = 0; i < 30; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(host.textContent).toContain("The screen");
    expect(toasts.error).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await act(async () => root.unmount());
    logged.mockRestore();
  });
});
