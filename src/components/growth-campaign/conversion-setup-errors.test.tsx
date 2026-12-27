// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-960: Growth › Tracking never shows nothing for a failed read, and never leaves a loading skeleton up when there is no business to read for. */
const h = vi.hoisted(() => ({ business: { _id: "B1" } as { _id: string } | null, integrations: vi.fn(), metaAccounts: vi.fn(), googleAccounts: vi.fn() }));

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business }) }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: (...a: unknown[]) => h.integrations(...a) } }));
vi.mock("@/lib/api/meta-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/meta-ads")>()), metaAdsApi: { listAdAccounts: (...a: unknown[]) => h.metaAccounts(...a) } }));
vi.mock("@/lib/api/google-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/google-ads")>()), googleAdsApi: { listAdAccounts: (...a: unknown[]) => h.googleAccounts(...a) } }));
vi.mock("./meta-dataset-card", () => ({ MetaDatasetCard: () => "META-DATASET" }));
vi.mock("./google-conversion-section", () => ({ GoogleConversionTrackingSection: () => "GOOGLE-CONVERSION" }));
vi.mock("./google-website-conversion-section", () => ({ GoogleWebsiteConversionSection: () => "GOOGLE-WEBSITE" }));

const { ConversionSetup } = await import("./conversion-setup");

const FACEBOOK = { provider: "facebook", connected: true, status: "active", account: { extra: { adAccounts: [{ id: "act_1", name: "Main" }], capabilities: {} } } };
const GOOGLE = { provider: "google_ads", connected: true, status: "active" };

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.business = { _id: "B1" };
  h.integrations.mockReset().mockResolvedValue({ integrations: [] });
  h.metaAccounts.mockReset();
  h.googleAccounts.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><ConversionSetup /></QueryClientProvider>); });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const skeletons = () => container.querySelectorAll('[data-slot="skeleton"]').length;
const retryButton = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"));

describe("ConversionSetup: failures and no business", () => {
  it("★the connected-accounts read fails: an error with a retry that reads again", async () => {
    h.integrations.mockRejectedValueOnce(new Error("down")).mockResolvedValue({ integrations: [] });
    await mount();
    expect(container.textContent).toContain("Couldn't load your connected accounts");
    expect(skeletons()).toBe(0);
    await act(async () => retryButton()!.click());
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.textContent).toContain("conversions are set up once");
  });

  it("★Instagram and Facebook ad accounts fail to read: an error with a retry, no dataset card", async () => {
    h.integrations.mockResolvedValue({ integrations: [FACEBOOK] });
    h.metaAccounts.mockRejectedValue(new Error("down"));
    await mount();
    expect(container.textContent).toContain("Couldn't load your Instagram and Facebook ad accounts");
    expect(container.textContent).not.toContain("META-DATASET");
    expect(retryButton()).toBeTruthy();
  });

  it("★Google ad accounts fail to read: an error with a retry", async () => {
    h.integrations.mockResolvedValue({ integrations: [GOOGLE] });
    h.googleAccounts.mockRejectedValue(new Error("down"));
    await mount();
    expect(container.textContent).toContain("Couldn't load your Google ad accounts");
    expect(retryButton()).toBeTruthy();
  });

  it("★no business: a connected channel says so instead of a skeleton that never goes", async () => {
    h.business = null;
    h.integrations.mockResolvedValue({ integrations: [FACEBOOK, GOOGLE] });
    await mount();
    expect(skeletons()).toBe(0);
    expect(container.textContent).toContain("Pick a business to set up conversions.");
    expect(h.metaAccounts).not.toHaveBeenCalled();
    expect(h.googleAccounts).not.toHaveBeenCalled();
  });
});
