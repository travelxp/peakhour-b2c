// @vitest-environment jsdom
/**
 * Settings > General with no org or business open (once sign-in has settled): the "Pick a business" state Billing shows, never an endless spinner. A disabled org read is "pending" for ever.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ auth: { org: null, orgs: [], business: null, isLoading: false } as Record<string, unknown> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => h.auth }));
vi.mock("@/hooks/use-dashboard-org", () => ({
  useDashboardOrg: () => ({ data: undefined, isError: false, isPending: true, refetch: () => undefined }),
  useBusinessCategoryLabel: () => null,
  useCanChangeCategory: () => false,
}));
vi.mock("@/hooks/use-commerce-summary", () => ({ useCommerceSummary: () => ({ data: undefined }) }));
vi.mock("@/lib/general-rules", () => ({ FALLBACK_COUNTRY_RULES: {}, useGeneralRules: () => ({ data: undefined, isError: false }) }));
vi.mock("./_components/general-form", () => ({ GeneralForm: () => <div data-testid="form" /> }));
vi.mock("./_components/connect-notices", () => ({ ConnectNotices: () => null }));
vi.mock("@/components/integrations/integration-fit-attention", () => ({ IntegrationFitAttention: () => null }));
vi.mock("@/components/drive/drive-privacy-card", () => ({ DrivePrivacyCard: () => null }));
vi.mock("@/lib/drive/files-state", () => ({ driveAbilities: () => ({}) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { default: SettingsPage } = await import("./page");

function html(): string {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<SettingsPage />));
  const out = host.innerHTML;
  act(() => root.unmount());
  return out;
}

describe("General with no business open", () => {
  it("★once auth has settled it says 'Pick a business', with no spinner", () => {
    h.auth = { org: null, orgs: [], business: null, isLoading: false };
    const out = html();
    expect(out).toContain("Pick a business");
    expect(out).not.toContain("Loading settings");
  });
  it("while sign-in is still settling it shows the spinner, not the empty state", () => {
    h.auth = { org: null, orgs: [], business: null, isLoading: true };
    const out = html();
    expect(out).toContain("Loading settings");
    expect(out).not.toContain("Pick a business");
  });
});
