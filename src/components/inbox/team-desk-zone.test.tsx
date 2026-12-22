// @vitest-environment jsdom
/**
 * The team hours form is not built until the zone is known (when the team has none saved): it never opens on "UTC".
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ zone: null as string | null, saved: undefined as string | undefined }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZone: () => h.zone }));
vi.mock("@/hooks/use-desk-settings", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-desk-settings")>()),
  useDeskSettings: () => ({ isError: false, data: { settings: { hours: h.saved ? { enabled: true, timezone: h.saved, days: [] } : undefined } } }),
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
    expect(source).not.toMatch(/useWhenZone\(\) \?\? "UTC"/);
    expect(source).toMatch(/zone === null && !data\.settings\.hours\?\.timezone/);
  });
  it("shows Loading… and no hours form while the zone is unknown and none is saved", async () => {
    h.zone = null;
    h.saved = undefined;
    const { TeamDeskCard } = await import("./team-desk-card");
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><TeamDeskCard role="owner" /></QueryClientProvider>));
    expect(host.textContent).toContain("Loading");
    expect(host.querySelector("#desk-zone")).toBeNull();
    act(() => root.unmount());
  });
});
