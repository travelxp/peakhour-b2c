// @vitest-environment jsdom
/** The compare toggle may keep the figures on screen; a business, property or window switch must never show the OTHER one's Google Analytics figures. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ business: "biz-a", get: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: h.business } }) }));
vi.mock("@/lib/api", () => ({ api: { get: h.get } }));

const { useAnalyticsInsights, onlyCompareChanged } = await import("./use-analytics-insights");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.business = "biz-a";
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // the second read (a different key) never answers, so what is on screen is the placeholder or nothing
  h.get.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Probe({ opts }: { opts: { windowDays?: number; compare?: boolean } }) {
  const q = useAnalyticsInsights(undefined, true, opts);
  // the figure is drawn, so the test reads the DOM (nothing is assigned to an outer variable during render)
  return <p data-testid="figure">{q.data ? String((q.data as unknown as { marker: string }).marker) : "none"}</p>;
}
let qc: QueryClient;
const mount = (opts: { windowDays?: number; compare?: boolean }) => act(() => root.render(<QueryClientProvider client={qc}><Probe opts={opts} /></QueryClientProvider>));
const shown = () => container.querySelector('[data-testid="figure"]')?.textContent;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

describe("analytics insights placeholder", () => {
  it("onlyCompareChanged: only the last key part may differ", () => {
    expect(onlyCompareChanged(["k", "b", "p", 28, "plain"], ["k", "b", "p", 28, "compare"])).toBe(true);
    expect(onlyCompareChanged(["k", "a", "p", 28, "plain"], ["k", "b", "p", 28, "plain"])).toBe(false);
    expect(onlyCompareChanged(["k", "b", "p", 7, "plain"], ["k", "b", "p", 28, "plain"])).toBe(false);
    expect(onlyCompareChanged(undefined, ["k"])).toBe(false);
  });

  it("toggling compare keeps the figures on screen while the new read loads", async () => {
    h.get.mockResolvedValueOnce({ connected: true, marker: "A-plain" });
    mount({ windowDays: 28, compare: false });
    await settle();
    expect(shown()).toBe("A-plain");
    h.get.mockReturnValueOnce(new Promise(() => {}));
    mount({ windowDays: 28, compare: true });
    await settle();
    expect(shown()).toBe("A-plain");
  });

  it("a business switch shows none of the old business's figures while the new read loads", async () => {
    h.get.mockResolvedValueOnce({ connected: true, marker: "biz-a-figures" });
    mount({ windowDays: 28, compare: true });
    await settle();
    expect(shown()).toBe("biz-a-figures");
    h.business = "biz-b";
    h.get.mockReturnValueOnce(new Promise(() => {}));
    mount({ windowDays: 28, compare: true });
    await settle();
    expect(shown()).toBe("none");
  });

  it("a window switch shows none of the old window's figures either", async () => {
    h.get.mockResolvedValueOnce({ connected: true, marker: "w28" });
    mount({ windowDays: 28, compare: true });
    await settle();
    h.get.mockReturnValueOnce(new Promise(() => {}));
    mount({ windowDays: 7, compare: true });
    await settle();
    expect(shown()).toBe("none");
  });
});
