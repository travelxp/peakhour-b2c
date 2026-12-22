// @vitest-environment jsdom
/**
 * The team hours form takes its zone from the business (`businessTimeZone` on the desk settings read): a known zone is shown as a line, an unset one asks the person to choose in the shared picker, and the form
 * is never built from a guessed "UTC" or the browser's zone.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ businessTimeZone: null as string | null | undefined }));
vi.mock("@/hooks/use-desk-settings", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-desk-settings")>()),
  useDeskSettings: () => ({ isError: false, data: { businessTimeZone: h.businessTimeZone, defaults: { awayMessage: "We are away.", opensToken: "{opens}" }, settings: { firstResponseMinutes: 15, autoAssign: { enabled: false, availableUserIds: [] }, hours: { enabled: true, timezone: "", days: [] } } } }),
  useDeskTeam: () => ({ data: undefined }),
  useDeskTags: () => ({ data: undefined }),
  useSaveDeskSettings: () => ({ mutateAsync: vi.fn() }),
  useTagAdmin: () => ({}),
}));
vi.mock("@/hooks/use-insights", () => ({ useInsights: () => ({ data: undefined }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, user: { _id: "u1" } }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function draw() {
  const { TeamDeskCard } = await import("./team-desk-card");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(<QueryClientProvider client={new QueryClient()}><TeamDeskCard role="owner" /></QueryClientProvider>));
  return { host, done: () => act(() => root.unmount()) };
}

describe("TeamDeskCard and the business zone", () => {
  it("source: the card never builds the form from a guessed 'UTC' and does not read a zone of its own", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(resolve(process.cwd(), "src/components/inbox/team-desk-card.tsx"), "utf8");
    expect(source).not.toMatch(/\?\? "UTC"/);
    expect(source).toMatch(/data\.businessTimeZone/);
  });
  it("a business with a zone shows 'Hours are in ...' with a link to Settings, and no picker", async () => {
    h.businessTimeZone = "Asia/Kolkata";
    const { host, done } = await draw();
    expect(host.querySelector('[data-testid="desk-zone-line"]')).not.toBeNull();
    expect(host.querySelector("#desk-zone")).toBeNull();
    expect(host.querySelector('a[href="/dashboard/settings"]')).not.toBeNull();
    done();
  });
  it("a business with NO zone gets an empty picker and the choose note: never 'UTC'", async () => {
    h.businessTimeZone = null;
    const { host, done } = await draw();
    expect(host.querySelector("#desk-zone")).not.toBeNull();
    expect(host.querySelector('[data-testid="desk-zone-choose"]')?.textContent).toContain("Choose your business time zone");
    expect(host.textContent).not.toContain("UTC");
    done();
  });
});
