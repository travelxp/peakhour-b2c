// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/**
 * The Peaks page and the business time zone, through the real page (owner 2026-12-23: never a date in UTC or the browser's zone):
 *  - zone UNSET (or no business): the pick-a-zone prompt, no usage tiles, no window picker;
 *  - zone read FAILED: an error with Try again, and Try again calls the zone's own retry;
 *  - zone LOADING: a loading state, no prompt and no error;
 *  - zone KNOWN: the window picker and the overview are drawn.
 */
const h = vi.hoisted(() => ({ zone: { kind: "loading" } as unknown }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<typeof import("@tanstack/react-query")>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/upgrade/payment-modal-lazy", () => ({ PaymentModal: () => null }));
vi.mock("@/components/media/storage-peaks-card", () => ({ StoragePeaksCard: () => null }));
vi.mock("@/components/dashboard/shopper-cap-card", () => ({ ShopperCapCard: () => null }));
vi.mock("@/components/peaks/peaks-overview", () => ({ PeaksOverview: () => <div data-testid="overview" /> }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useTeamTimeZone: () => h.zone }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => <div data-testid="window-picker" /> }));
vi.mock("@/components/peaks/shopper-charges-card", () => ({ ShopperChargesCard: () => null }));
vi.mock("@/components/peaks/record-links-card", () => ({ RecordLinksCard: () => null }));
vi.mock("@/components/peaks/record-parts", () => ({ PeaksTabs: () => null }));
vi.mock("@/hooks/use-peaks-packs", async (orig) => ({ ...(await orig<typeof import("@/hooks/use-peaks-packs")>()), usePeaksPacks: () => ({ isLoading: false, isError: false, data: { countryStatus: "live", packs: [] } }) }));
vi.mock("@/hooks/use-credits", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-credits")>()),
  useCreditsBalance: () => ({ data: undefined, isLoading: false }),
  useCreditsRateCard: () => ({ data: { useCases: [] }, isLoading: false }),
  useCreditsWindowLimits: () => ({}),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { default: PeaksPage } = await import("./page");

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});
function draw(zone: unknown) {
  h.zone = zone;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<PeaksPage />));
}
const tryAgain = () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"));

describe("the Peaks page and the business time zone", () => {
  it.each([["unset"], ["none"]])("zone %s: the pick-a-zone prompt, no tiles and no window picker", (kind) => {
    draw({ kind });
    expect(host.querySelector('[data-slot="zone-unset"]')?.textContent).toContain("Pick your business time zone");
    expect(host.querySelector('[data-testid="overview"]')).toBeNull();
    expect(host.querySelector('[data-testid="window-picker"]')).toBeNull();
  });
  it("zone read failed: an error with Try again, and Try again calls the zone's retry", () => {
    const retry = vi.fn();
    draw({ kind: "error", retry });
    expect(host.querySelector('[data-slot="error-state"]')?.textContent).toContain("could not read your business time zone");
    expect(host.querySelector('[data-testid="overview"]')).toBeNull();
    expect(host.querySelector('[data-slot="zone-unset"]')).toBeNull();
    act(() => tryAgain()!.click());
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it("zone loading: no prompt, no error, and no usage dates", () => {
    draw({ kind: "loading" });
    expect(host.querySelector('[data-slot="zone-unset"]')).toBeNull();
    expect(host.querySelector('[data-slot="error-state"]')).toBeNull();
    expect(host.querySelector('[data-testid="overview"]')).toBeNull();
    expect(host.querySelector('[data-testid="window-picker"]')).toBeNull();
  });
  it("zone known: the picker and the overview are drawn (the control)", () => {
    draw({ kind: "zone", zone: "America/New_York" });
    expect(host.querySelector('[data-testid="overview"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="window-picker"]')).not.toBeNull();
    expect(host.querySelector('[data-slot="zone-unset"]')).toBeNull();
  });
});
