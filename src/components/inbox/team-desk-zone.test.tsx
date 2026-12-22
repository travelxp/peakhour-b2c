// @vitest-environment jsdom
/**
 * The team hours form is not built until the zone is known (when the team has none saved): it never opens on "UTC".
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ zone: null as string | null, status: "pending" as "pending" | "ready" | "error", saved: undefined as string | undefined, enabled: true }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => ({ zone: h.zone, status: h.status, retry: () => undefined }) }));
vi.mock("@/hooks/use-desk-settings", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-desk-settings")>()),
  useDeskSettings: () => ({ isError: false, data: { defaults: { awayMessage: "We are away.", opensToken: "{opens}" }, settings: { firstResponseMinutes: 15, autoAssign: { enabled: false, availableUserIds: [] }, hours: h.saved !== undefined ? { enabled: h.enabled, timezone: h.saved, days: [] } : undefined } } }),
  useDeskTeam: () => ({ data: undefined }),
  useDeskTags: () => ({ data: undefined }),
  useSaveDeskSettings: () => ({ mutateAsync: vi.fn() }),
  useTagAdmin: () => ({}),
}));
vi.mock("@/hooks/use-insights", () => ({ useInsights: () => ({ data: undefined }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, user: { _id: "u1" } }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("TeamDeskCard waits for the zone", () => {
  it("source: the form is not built from a guessed 'UTC' while the zone is unknown", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(resolve(process.cwd(), "src/components/inbox/team-desk-card.tsx"), "utf8");
    expect(source).not.toMatch(/\?\? "UTC"/);
    expect(source).toMatch(/zone === null && zoneStatus === "pending" && !data\.settings\.hours\?\.timezone/);
  });
  it("shows Loading… and no hours form while the zone is unknown and none is saved", async () => {
    h.zone = null;
    h.status = "pending";
    h.saved = undefined;
    const { TeamDeskCard } = await import("./team-desk-card");
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><TeamDeskCard role="owner" /></QueryClientProvider>));
    expect(host.textContent).toContain("Loading");
    expect(host.querySelector("#desk-zone")).toBeNull();
    act(() => root.unmount());
  });
  it("once the zone read has SETTLED and failed, the form is drawn with an EMPTY zone picker and a note: never 'UTC', never a form that stays on Loading", async () => {
    h.zone = null;
    h.status = "error";
    h.saved = "";
    h.enabled = true;
    const { TeamDeskCard } = await import("./team-desk-card");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><TeamDeskCard role="owner" /></QueryClientProvider>));
    expect(host.textContent).not.toContain("Loading");
    expect(host.querySelector("#desk-zone")).not.toBeNull();
    expect(host.querySelector('[data-slot="zone-unknown"]')).not.toBeNull();
    expect(host.textContent).not.toContain("UTC");
    // ★THE READ FAILED: only now does the form say it could not be read
    expect(host.querySelector('[data-slot="zone-unknown"]')?.textContent).toContain("could not read");
    act(() => root.unmount());
  });
  it("★a zone that was READ and is simply UNSET says only 'Pick the one your hours are in', never that it could not be read", async () => {
    h.zone = null;
    h.status = "ready";
    h.saved = "";
    h.enabled = true;
    const { TeamDeskCard } = await import("./team-desk-card");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><TeamDeskCard role="owner" /></QueryClientProvider>));
    const note = host.querySelector('[data-slot="zone-unknown"]')?.textContent ?? "";
    expect(note).toBe("Pick the one your hours are in.");
    expect(note).not.toContain("could not read");
    act(() => root.unmount());
  });
  it("a zone that is known fills the picker and shows no note", async () => {
    h.zone = "Asia/Kolkata";
    h.status = "ready";
    h.saved = "";
    h.enabled = true;
    const { TeamDeskCard } = await import("./team-desk-card");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><TeamDeskCard role="owner" /></QueryClientProvider>));
    expect(host.querySelector('[data-slot="zone-unknown"]')).toBeNull();
    act(() => root.unmount());
  });
});
