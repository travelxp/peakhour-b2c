// @vitest-environment jsdom
/**
 * The business zone is resolved ONCE (the dashboard layout's provider) and `useLocale` reads it from there.
 * WHAT ONLY THESE TESTS CAN GET WRONG: dates formatted in the person's old preference zone, a provider-less page failing for want of a QueryClient, and every component opening its own zone query.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ zone: "Asia/Kolkata" as string | null, status: "ready" as "pending" | "ready" | "error", calls: 0 }));
vi.mock("@/hooks/use-when-zone", () => ({
  useWhenZoneState: () => {
    h.calls++;
    return { zone: h.zone, status: h.status, retry: () => undefined };
  },
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { timezone: "Pacific/Honolulu" } }, org: { currency: "INR" } }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { BusinessZoneProvider, BusinessZoneGate } = await import("./business-zone-provider");
const { useLocale } = await import("@/hooks/use-locale");

const AT = "2026-03-01T18:40:00Z"; // 00:10 on 2 March in Kolkata, 08:40 on 1 March in Honolulu

function Probe({ id }: { id: string }) {
  const { formatDateTime } = useLocale();
  return <span data-testid={id}>{formatDateTime(AT)}</span>;
}
function draw(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { host, done: () => act(() => root.unmount()) };
}

describe("useLocale under the provider", () => {
  it("formats in the business zone, not the person's old preference, and resolves the zone once for many components", () => {
    h.calls = 0;
    const { host, done } = draw(
      <BusinessZoneProvider>
        <Probe id="a" />
        <Probe id="b" />
        <Probe id="c" />
      </BusinessZoneProvider>,
    );
    const texts = [...host.querySelectorAll("span")].map((s) => s.textContent);
    expect(texts).toHaveLength(3);
    for (const t of texts) expect(t).toMatch(/12:10/);
    expect(h.calls).toBe(1);
    done();
  });
  it("the page waits behind a skeleton while the zone is unknown, so no date is drawn in a guessed zone and then flips; the zone arriving opens it", () => {
    h.zone = null;
    h.status = "pending";
    const tree = (
      <BusinessZoneProvider>
        <BusinessZoneGate>
          <Probe id="page" />
        </BusinessZoneGate>
      </BusinessZoneProvider>
    );
    const { host, done } = draw(tree);
    expect(host.querySelector('[data-slot="zone-gate"]')).not.toBeNull();
    expect(host.querySelector("[data-testid=page]")).toBeNull();
    done();
    h.zone = "Asia/Kolkata";
    h.status = "ready";
    const again = draw(tree);
    expect(again.host.querySelector('[data-slot="zone-gate"]')).toBeNull();
    expect(again.host.textContent).toMatch(/12:10/);
    again.done();
  });
  it("a zone that could not be read opens the gate (nothing more to wait for) and the page gets no zone, never a guess", () => {
    h.zone = null;
    h.status = "error";
    const { host, done } = draw(
      <BusinessZoneProvider>
        <BusinessZoneGate>
          <Probe id="page" />
        </BusinessZoneGate>
      </BusinessZoneProvider>,
    );
    expect(host.querySelector('[data-slot="zone-gate"]')).toBeNull();
    expect(host.querySelector("[data-testid=page]")).not.toBeNull();
    done();
    h.zone = "Asia/Kolkata";
    h.status = "ready";
  });
  it("outside the dashboard (no provider) it still renders: the browser's zone, never the person's old preference", () => {
    h.calls = 0;
    const { host, done } = draw(<Probe id="x" />);
    expect(host.textContent).not.toMatch(/8:40/);
    expect(h.calls).toBe(0);
    done();
  });
});
