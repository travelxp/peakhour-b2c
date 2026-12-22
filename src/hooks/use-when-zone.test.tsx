// @vitest-environment jsdom
/**
 * `useWhenZone`: no zone is answered while what decides it is still loading, so a screen never computes "today" (or opens an hours form) on a guess that then flips.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ zone: { isPending: false, isError: false, refetch: () => undefined, data: undefined as { businessTimeZone?: string | null } | undefined }, org: { isPending: false, data: undefined as { address?: { country?: string } } | undefined } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => h.zone }));
vi.mock("@/hooks/use-dashboard-org", () => ({ useDashboardOrg: () => h.org }));
vi.mock("@/hooks/use-desk-settings", () => ({ deskKeys: { zone: (id: string) => ["zone", id] } }));
vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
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
  it("once both have settled the country's default (or the browser's for a multi-zone country) answers", () => {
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
  it("a failed REFRESH with a zone already read keeps that zone", () => {
    h.zone = { isPending: false, isError: true, refetch: () => undefined, data: { businessTimeZone: "Europe/London" } };
    h.org = { isPending: false, data: undefined };
    expect(read()).toBe("Europe/London");
  });
});
