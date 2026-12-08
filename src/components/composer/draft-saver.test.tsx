// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { useDraftSaver, DraftSaver } = await import("./draft-saver");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ value, save }: { value: string | null; save: (v: string) => Promise<void> }) {
  useDraftSaver<string>({ value, save });
  return null;
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("auto-save sends only what changed (FX-ROLES: a draft that is only opened is not saved back)", () => {
  it("does not save the value the host mounted with, however long it waits", async () => {
    const save = vi.fn(async () => {});
    await act(async () => root.render(<Probe value="<p>as opened</p>" save={save} />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(save).not.toHaveBeenCalled();
  });
  it("saves a value the person changes, once, after the debounce", async () => {
    const save = vi.fn<(v: string) => Promise<void>>(async () => {});
    await act(async () => root.render(<Probe value="<p>as opened</p>" save={save} />));
    await act(async () => root.render(<Probe value="<p>edited</p>" save={save} />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0]).toBe("<p>edited</p>");
  });
});

describe("the status pill on a 409", () => {
  const conflict = Object.assign(new Error("This changed while you were editing. Reload."), { status: 409 });
  it("says the api's sentence and offers no Retry", () => {
    const html = renderToStaticMarkup(<DraftSaver status="error" lastSavedAt={null} lastError={conflict} onRetry={() => {}} />);
    expect(html).toContain("This changed while you were editing. Reload.");
    expect(html).not.toContain("Retry");
    expect(html).not.toContain("Save failed");
  });
  it("any other failure still says Save failed with Retry", () => {
    const html = renderToStaticMarkup(<DraftSaver status="error" lastSavedAt={null} lastError={new Error("boom")} onRetry={() => {}} />);
    expect(html).toContain("Save failed");
    expect(html).toContain("Retry");
  });
});
