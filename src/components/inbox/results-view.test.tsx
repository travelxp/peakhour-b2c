// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** INBOXR: "Orders the assistant helped with" is one count across every channel, and the By channel table carries an Orders helped column with the DM channels that had orders. */

const h = vi.hoisted(() => ({ results: vi.fn() }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ days: 28, from: "2026-11-10", to: "2026-12-07", prevFrom: null, prevTo: null, compare: false, compareLabel: "", label: "Last 28 days" }) }));
vi.mock("@/hooks/use-support-results", () => ({ useSupportResults: (p: { channel: string }) => h.results(p), useCsatSetting: () => ({ isPending: false, mutate: vi.fn(), error: null }) }));
vi.mock("@/hooks/use-wa-analytics", () => ({ useWaAnalytics: () => ({ data: { windowDays: 28, resolved: { count: 5 }, assisted: { count: 999 } }, isError: false }) }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "UTC" }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useWaOrderOnlyOn: () => false }));

const { ResultsView } = await import("./results-view");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const spread = { count: 0, medianMs: null, p90Ms: null };
const metrics = {
  conversations: { total: 10, whatsapp: 7, storefront: 3 }, aiResolved: { share: 0.5, count: 5, settled: 10 }, firstReply: { ...spread }, csat: { average: null, responses: 0, asked: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, byResolvedBy: { ai: { average: null, responses: 0 }, human: { average: null, responses: 0 } } },
  volume: { byChannel: { whatsapp: 1, storefront: 1 }, byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, whatsapp: 0, storefront: 0 })) }, handOver: { count: 0, rate: null, reasons: [] }, resolution: { count: 0, medianMs: null, p90Ms: null }, timeZone: "UTC", truncated: false,
};
const side = (orders: number) => ({ orders, value: null, currency: null });
const handler = (orders: number) => ({ orders, value: null, currency: null });
const data = (byChannel: Record<string, unknown>, orders: number, assistant?: number) => ({ metrics, people: [], csatEnabled: true, revenue: { basis: "estimated", orders, value: null, currency: null, mixedCurrency: false, truncated: false, byChannel, ...(assistant === undefined ? {} : { byHandler: { assistant: handler(assistant), person: handler(orders - assistant - 5), unsplit: handler(5) } }) } });

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

async function show(all: unknown) {
  h.results.mockImplementation((p: { channel: string }) => ({ data: all, isPending: false, isError: false, refetch: vi.fn(), channel: p.channel }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<ResultsView />));
}

describe("orders helped on every channel", () => {
  it("the tile is the orders behind the sales card, not the WhatsApp-only count", async () => {
    await show(data({ whatsapp: side(29), storefront: side(7), instagram: side(9), messenger: side(0), x: null }, 45));
    const tile = [...host.querySelectorAll("*")].find((e) => e.textContent?.startsWith("Orders the assistant helped with") && e.children.length > 0 && e.textContent.includes("every channel"));
    expect(tile?.textContent).toContain("45");
    expect(tile?.textContent).toContain("Estimated");
    expect(host.textContent).not.toContain("999");
  });
  it("the tile counts what the assistant handled alone; the table's column is named for what it counts (orders from chats, person-handled ones included)", async () => {
    await show(data({ whatsapp: side(29), storefront: side(7), instagram: side(9), messenger: side(0), x: null }, 45, 20));
    const tile = [...host.querySelectorAll("*")].find((e) => e.textContent?.startsWith("Orders the assistant helped with") && e.children.length > 0);
    expect(tile?.textContent).toContain("20");
    expect(tile?.textContent).not.toContain("45");
    const table = host.querySelector("table")!;
    expect(table.textContent).toContain("Orders from chats");
    expect(table.textContent).not.toContain("Orders helped");
  });
  it("the table has an Orders from chats column, and a DM channel row only when it had orders", async () => {
    await show(data({ whatsapp: side(29), storefront: side(7), instagram: side(9), messenger: side(0), x: null }, 45));
    const table = host.querySelector("table")!;
    expect(table.textContent).toContain("Orders from chats");
    const rows = [...table.querySelectorAll("tbody tr")].map((r) => r.textContent ?? "");
    expect(rows.some((r) => r.startsWith("WhatsApp") && r.includes("29"))).toBe(true);
    const ig = rows.find((r) => r.startsWith("Instagram"));
    expect(ig).toContain("9");
    expect(ig).toContain("Not measured");
    expect(rows.some((r) => r.startsWith("Messenger") || r.startsWith("X"))).toBe(false);
  });
  it("an older api with no DM keys shows the two channels it always did", async () => {
    await show(data({ whatsapp: side(2), storefront: side(1) }, 3));
    const rows = [...host.querySelectorAll("table tbody tr")].map((r) => r.textContent ?? "");
    expect(rows).toHaveLength(2);
  });
});
