// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ query: { isError: false, isFetching: false, refetch: vi.fn() } }));
vi.mock("@/components/growth/use-measurement-health-query", () => ({ useMeasurementHealthQuery: () => h.query }));

const { GoogleStatusNotice } = await import("./google-status-notice");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  h.query = { isError: false, isFetching: false, refetch: vi.fn() };
});
const mount = () => act(async () => { root.render(<GoogleStatusNotice />); });

describe("GoogleStatusNotice (Connected accounts, Website and Google)", () => {
  it("says the drawn sentence when the Google status cannot be read, and Try again re-reads", async () => {
    h.query = { isError: true, isFetching: false, refetch: vi.fn().mockResolvedValue(undefined) };
    await mount();
    expect(container.textContent).toContain(
      "Couldn't load the status of your Google accounts. They may be fine; Peakhour just can't check right now. Analytics, Search Console and Business Profile keep their last known state.",
    );
    expect(container.textContent).not.toMatch(/No integrations found/);
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
    await act(async () => retry.click());
    expect(h.query.refetch).toHaveBeenCalledTimes(1);
  });

  it("shows nothing after a successful read", async () => {
    await mount();
    expect(container.textContent).toBe("");
  });
});
