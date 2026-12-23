// @vitest-environment jsdom
/**
 * `useWhenZone`: no zone is answered while what decides it is still loading, so a screen never computes "today" (or opens an hours form) on a guess that then flips.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ zone: { isPending: false, isError: false, refetch: () => undefined, data: undefined as { businessTimeZone?: string | null } | undefined }, org: { isPending: false, data: undefined as { address?: { country?: string } } | undefined }, business: { _id: "b1" } as { _id: string } | null, options: undefined as { retry?: number; enabled?: boolean } | undefined, orgOptions: undefined as { enabled?: boolean } | undefined }));
vi.mock("@tanstack/react-query", () => ({ useQuery: (o: { retry?: number; enabled?: boolean }) => { h.options = o; return h.zone; } }));
vi.mock("@/hooks/use-dashboard-org", () => ({ useDashboardOrg: (o?: { enabled?: boolean }) => { h.orgOptions = o; return h.org; } }));
vi.mock("@/hooks/use-desk-settings", () => ({ deskKeys: { zone: (id: string) => ["zone", id] } }));
vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { useWhenZone, useWhenZoneState } = await import("./use-when-zone");

function read(): string | null {
  const Probe = () => <span>{String(useWhenZone())}</span>;
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<Probe />));
  const text = host.textContent;
  act(() => root.unmount());
  return text === "null" ? null : text;
}

describe("useWhenZone", () => {
  it("is null while the zone query is pending", () => {
    h.zone = { isPending: true, isError: false, refetch: () => undefined, data: undefined };
    h.org = { isPending: false, data: { address: { country: "IN" } } };
    expect(read()).toBeNull();
  });
  it("is null while the org (and so the country) is pending and the business has no readable zone", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: null } };
    h.org = { isPending: true, data: undefined };
    expect(read()).toBeNull();
  });
  it("a readable business zone is answered even while the org is still loading", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    h.org = { isPending: true, data: undefined };
    expect(read()).toBe("Europe/London");
  });
  it("once both have settled the country's default answers", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: null } };
    h.org = { isPending: false, data: { address: { country: "IN" } } };
    expect(read()).toBe("Asia/Kolkata");
  });
  it("a zone read that FAILED with nothing to show is null and an error: never the country's or the browser's zone", () => {
    h.zone = { isPending: false, isError: true, refetch: () => undefined, data: undefined };
    h.org = { isPending: false, data: { address: { country: "IN" } } };
    expect(read()).toBeNull();
    const Probe = () => <span>{useWhenZoneState().status}</span>;
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    expect(host.textContent).toBe("error");
    act(() => root.unmount());
  });
  it("★the api answers a failed zone read with an ERROR (503), which is an error with a Retry, never 'unset' (a 200 with no zone)", () => {
    const refetch = vi.fn();
    // 503: the query errored and has no data
    h.zone = { isPending: false, isError: true, refetch, data: undefined };
    h.org = { isPending: false, data: undefined };
    const seen: Array<ReturnType<typeof useWhenZoneState>> = [];
    const Probe = () => {
      const st = useWhenZoneState();
      seen.push(st);
      return <span>{st.status}</span>;
    };
    const state = () => seen[seen.length - 1]!;
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    expect(state()).toMatchObject({ status: "error", zone: null, unset: false });
    act(() => state().retry());
    expect(refetch).toHaveBeenCalledTimes(1);
    // 200 with no zone and no country default is the OTHER state: unset, not an error
    h.zone = { isPending: false, isError: false, refetch, data: { businessTimeZone: null } };
    h.org = { isPending: false, data: { address: { country: "US" } } };
    act(() => root.render(<Probe />));
    expect(state()).toMatchObject({ status: "ready", zone: null, unset: true });
    act(() => root.unmount());
  });
  it("★the ORG read failed (nothing to show) while the business holds no readable zone: an ERROR, never 'unset' (the country that decides the default is unknown)", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: null } };
    h.org = { isPending: false, isError: true, data: undefined } as never;
    const Probe = () => {
      const st = useWhenZoneState();
      return <span>{`${st.status}|${String(st.zone)}|${st.unset}`}</span>;
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    expect(host.textContent).toBe("error|null|false");
    act(() => root.unmount());
    // a readable business zone needs no country: the same failed org read leaves it ready
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    const again = createRoot(host);
    act(() => again.render(<Probe />));
    expect(host.textContent).toBe("ready|Europe/London|false");
    act(() => again.unmount());
  });
  it("a failed REFRESH with a zone already read keeps that zone", () => {
    h.zone = { isPending: false, isError: true, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    h.org = { isPending: false, data: undefined };
    expect(read()).toBe("Europe/London");
  });

  it("★no business open: ready with no zone (the disabled query would stay pending for ever and hold the page), so the page's own 'pick a business' state draws", () => {
    h.business = null;
    h.zone = { isPending: true, isError: false, refetch: () => undefined, data: undefined };
    h.org = { isPending: true, data: undefined };
    const Probe = () => {
      const st = useWhenZoneState();
      return <span>{`${st.status}|${String(st.zone)}|${st.unset}`}</span>;
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    expect(host.textContent).toBe("ready|null|false");
    act(() => root.unmount());
    h.business = { _id: "b1" };
  });
  it("★never the browser's zone for a business: no setting and no country default is 'unset', not a guess", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: null } };
    h.org = { isPending: false, data: { address: { country: "DE" } } };
    const Probe = () => {
      const st = useWhenZoneState();
      return <span>{`${st.status}|${String(st.zone)}|${st.unset}`}</span>;
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    expect(host.textContent).toBe("ready|null|true");
    act(() => root.unmount());
  });
  it("a country with several zones is not guessed: unset, never the browser's zone", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: null } };
    h.org = { isPending: false, data: { address: { country: "US" } } };
    expect(read()).toBeNull();
  });
  it("★the org is read ONLY when /team-zone answered with no zone: a readable zone never waits on /dashboard/org", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    read();
    expect(h.orgOptions?.enabled).toBe(false);
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: null } };
    h.org = { isPending: false, data: { address: { country: "IN" } } };
    read();
    expect(h.orgOptions?.enabled).toBe(true);
    h.zone = { isPending: true, isError: false, refetch: () => undefined, data: undefined };
    read();
    expect(h.orgOptions?.enabled).toBe(false);
  });
  it("★the zone query retries once, not three times", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    read();
    expect(h.options?.retry).toBe(1);
  });
  it("★retry keeps ONE identity across renders, so the provider's useMemo holds", () => {
    h.zone = { isPending: false, isError: false, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    const seen: Array<() => void> = [];
    const Probe = () => { seen.push(useWhenZoneState().retry); return null; };
    const root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
    act(() => root.render(<Probe />));
    act(() => root.unmount());
    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
  });
});
