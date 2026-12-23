// @vitest-environment jsdom
/**
 * The business zone is resolved ONCE (the dashboard layout's provider) and `useLocale` reads it from there.
 * WHAT ONLY THESE TESTS CAN GET WRONG: dates formatted in the person's old preference zone, a provider-less page failing for want of a QueryClient, and every component opening its own zone query.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act, memo, useEffect, useState } from "react";

const h = vi.hoisted(() => ({ zone: "Asia/Kolkata" as string | null, status: "ready" as "pending" | "ready" | "error", unset: false, calls: 0, retry: vi.fn() }));
vi.mock("@/hooks/use-when-zone", () => ({
  useWhenZoneState: () => {
    h.calls++;
    return { zone: h.zone, status: h.status, unset: h.unset, retry: h.retry };
  },
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { timezone: "Pacific/Honolulu" } }, org: { currency: "INR" } }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { BusinessZoneProvider, BusinessZoneBanner, useBusinessZoneState } = await import("./business-zone-provider");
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

describe("★no business open, and no provider (round 12)", () => {
  function Sentence() {
    const { formatDateOrNull, formatDateTime } = useLocale();
    return <span data-testid="s">{`${formatDateTime(AT)}|${String(formatDateOrNull(AT))}`}</span>;
  }
  it("a dashboard with no business open (ready, no zone, not unset) shows the 'Zone not set' mark, and a sentence helper gives null", () => {
    h.zone = null;
    h.status = "ready";
    h.unset = false;
    const { host, done } = draw(<BusinessZoneProvider><Sentence /></BusinessZoneProvider>);
    expect(host.querySelector("[data-testid=s]")?.textContent).toBe("Zone not set|null");
    done();
    h.zone = "Asia/Kolkata";
  });
  it("with no provider (the CMS) dates read in IST, never the browser's or UTC", () => {
    const { host, done } = draw(<Sentence />);
    expect(host.querySelector("[data-testid=s]")?.textContent).toMatch(/^.*12:10.*\|/);
    done();
  });
});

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
  it("★no page waits for the zone: the children mount at once, only the date text is a placeholder until the zone is known, then it reads in the business zone", () => {
    h.zone = null;
    h.status = "pending";
    function Child() {
      return <b data-testid="child">child</b>;
    }
    const tree = (
      <BusinessZoneProvider>
        <Child />
        <Probe id="page" />
      </BusinessZoneProvider>
    );
    const { host, done } = draw(tree);
    expect(host.querySelector("[data-testid=child]")).not.toBeNull();
    expect(host.querySelector('[data-slot="zone-gate"]')).toBeNull();
    expect(host.querySelector("[data-testid=page]")?.textContent).toBe("\u2026");
    done();
    h.zone = "Asia/Kolkata";
    h.status = "ready";
    const again = draw(tree);
    expect(again.host.querySelector("[data-testid=page]")?.textContent).toMatch(/12:10/);
    again.done();
  });
  it("a zone that could not be read draws the page and a dash for the date, never the browser's zone", () => {
    h.zone = null;
    h.status = "error";
    const { host, done } = draw(
      <BusinessZoneProvider>
        <Probe id="page" />
      </BusinessZoneProvider>,
    );
    expect(host.querySelector("[data-testid=page]")?.textContent).toBe("-");
    done();
    h.zone = "Asia/Kolkata";
    h.status = "ready";
  });
  it("★a business that holds no zone reads a placeholder, never UTC and never the browser's zone; the banner says how to pick one", () => {
    h.zone = null;
    h.status = "ready";
    h.unset = true;
    const { host, done } = draw(
      <BusinessZoneProvider>
        <BusinessZoneBanner />
        <Probe id="page" />
      </BusinessZoneProvider>,
    );
    const text = host.querySelector("[data-testid=page]")?.textContent ?? "";
    expect(text).toBe("Zone not set");
    expect(text).not.toMatch(/6:40|UTC/);
    expect(host.querySelector("[data-slot=zone-unset] a")?.textContent).toBe("Pick your business time zone");
    expect(host.querySelector("[data-slot=zone-unset] a")?.getAttribute("href")).toBe("/dashboard/settings");
    done();
    h.zone = "Asia/Kolkata";
    h.unset = false;
  });
  it("outside the dashboard (no provider) it still renders: the browser's zone, never the person's old preference", () => {
    h.calls = 0;
    const { host, done } = draw(<Probe id="x" />);
    expect(host.textContent).not.toMatch(/8:40/);
    expect(h.calls).toBe(0);
    done();
  });
});

describe("the zone banner", () => {
  it("★a zone that could not be read draws ONE banner with a retry (from the state's own retry); pending and known draw none", () => {
    h.zone = null;
    h.status = "error";
    h.retry.mockClear();
    const { host, done } = draw(
      <BusinessZoneProvider>
        <BusinessZoneBanner />
        <Probe id="page" />
      </BusinessZoneProvider>,
    );
    expect(host.querySelectorAll('[data-slot="zone-banner"]')).toHaveLength(1);
    const retry = [...host.querySelectorAll("button")].find((b) => b.textContent === "Try again") as HTMLButtonElement;
    act(() => retry.click());
    expect(h.retry).toHaveBeenCalledTimes(1);
    done();
    for (const status of ["pending", "ready"] as const) {
      h.status = status;
      h.zone = status === "ready" ? "Asia/Kolkata" : null;
      const again = draw(
        <BusinessZoneProvider>
          <BusinessZoneBanner />
        </BusinessZoneProvider>,
      );
      expect(again.host.querySelector('[data-slot="zone-banner"]')).toBeNull();
      again.done();
    }
    h.zone = "Asia/Kolkata";
    h.status = "ready";
  });
  it("a date that is not there reads as before (the formatter's own mark), not the placeholder, while the zone is pending or failed", () => {
    function NoDate() {
      const { formatDate, formatDateTime } = useLocale();
      return <span data-testid="nd">{`${formatDate(null)}|${formatDateTime(null)}|${formatDate("")}`}</span>;
    }
    for (const status of ["pending", "error"] as const) {
      h.zone = null;
      h.status = status;
      const { host, done } = draw(
        <BusinessZoneProvider>
          <NoDate />
        </BusinessZoneProvider>,
      );
      const t = host.querySelector("[data-testid=nd]")?.textContent ?? "";
      expect(t).not.toContain("\u2026");
      expect(t).not.toContain("-|");
      expect(t).toBe("\u2014|\u2014|\u2014");
      done();
    }
    h.zone = "Asia/Kolkata";
    h.status = "ready";
  });
  it("★the provider's value is ONE object per answer: a consumer that is not given new props does not re-render when the layout does", () => {
    let renders = 0;
    const Consumer = memo(function Consumer() {
      renders++;
      return <i>{String(useBusinessZoneState()?.zone)}</i>;
    });
    let bump: () => void = () => undefined;
    function Layout() {
      const [, setN] = useState(0);
      useEffect(() => {
        bump = () => setN((n) => n + 1);
      }, []);
      return (
        <BusinessZoneProvider>
          <Consumer />
        </BusinessZoneProvider>
      );
    }
    const { done } = draw(<Layout />);
    expect(renders).toBe(1);
    act(() => bump());
    act(() => bump());
    expect(renders).toBe(1);
    done();
  });
});

describe("★ZoneProblem: the ledger, thread, Peaks and Inbox draw it in place of a time (round 14)", () => {
  it("unset draws the pick-a-zone prompt, a failed read draws an alert with Try again (its own retry), a known zone draws nothing", async () => {
    const { ZoneProblem } = await import("./business-zone-provider");
    h.zone = null;
    h.status = "ready";
    h.unset = true;
    const a = draw(
      <BusinessZoneProvider>
        <ZoneProblem />
      </BusinessZoneProvider>,
    );
    expect(a.host.querySelector('[data-slot="zone-unset"]')).not.toBeNull();
    expect(a.host.querySelector('[data-slot="zone-error"]')).toBeNull();
    a.done();
    h.unset = false;
    h.status = "error";
    h.retry.mockClear();
    const b = draw(
      <BusinessZoneProvider>
        <ZoneProblem />
      </BusinessZoneProvider>,
    );
    const retry = [...b.host.querySelectorAll("button")].find((x) => x.textContent === "Try again") as HTMLButtonElement;
    act(() => retry.click());
    expect(h.retry).toHaveBeenCalledTimes(1);
    expect(b.host.querySelector('[data-slot="zone-unset"]')).toBeNull();
    b.done();
    h.zone = "Asia/Kolkata";
    h.status = "ready";
    const c = draw(
      <BusinessZoneProvider>
        <ZoneProblem />
      </BusinessZoneProvider>,
    );
    expect(c.host.innerHTML).toBe("");
    c.done();
  });

  it("★with no known zone the plain formatter draws nothing, never UTC", async () => {
    const { formatInBusinessZone } = await import("@/lib/zoned-format");
    expect(formatInBusinessZone(AT, "en-US", { hour: "numeric" }, null)).toBe("");
    expect(formatInBusinessZone(AT, "en-US", { hour: "numeric", hour12: false }, "Asia/Kolkata")).toBe("00");
  });
});
