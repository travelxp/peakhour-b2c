// @vitest-environment jsdom
/**
 * DC-2 - "apply to my future campaigns" writes the STORED declaration, and the api lets only an owner or admin change that.
 * A member is not offered the tick (one line says who can); and a 403 from that write gets the api's own sentence, not the
 * incomplete-declaration copy.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  settings: vi.fn(),
  updateSettings: vi.fn(),
  boost: vi.fn(),
  toastSuccess: vi.fn(),
  role: "owner" as string,
  currency: "INR" as string | null | undefined,
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: h.toastSuccess, error: vi.fn() }) }));
vi.mock("@/lib/api/growth", () => ({ growthApi: { settings: h.settings, updateSettings: h.updateSettings } }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { boost: h.boost } }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ business: { _id: "b1", currency: h.currency }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role }] }),
  useOptionalAuth: () => ({ business: { _id: "b1", currency: h.currency }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role }] }),
}));
vi.mock("./audience-preview", () => ({
  AudiencePreview: () => null,
  useAudienceProposal: () => ({ isPending: false, isError: false, data: { proposal: {} } }),
}));
vi.mock("@/components/ads/lead-form-picker", () => ({ LeadFormPicker: () => null }));

import { ApiError } from "@/lib/api";
import { BoostCampaignDialog } from "./boost-campaign-dialog";

let root: Root;
let host: HTMLElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
});
beforeEach(() => {
  Object.values(h).forEach((m) => typeof m === "function" && "mockReset" in m && m.mockReset());
  h.role = "owner";
  h.currency = "INR";
  h.settings.mockResolvedValue({
    settings: {},
    currentNoticeVersion: "v2",
    currentNoticeText: { notPolitical: "I confirm this is not political advertising", political: "p" },
  });
  h.boost.mockResolvedValue({ campaignId: "c1" });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

const flush = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
};

async function open() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  act(() => {
    root.render(
      <QueryClientProvider client={qc}>
        <BoostCampaignDialog open onOpenChange={() => {}} postUrn="urn:li:share:1" defaultName="Boost: x" />
      </QueryClientProvider>,
    );
  });
  await flush();
}
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const create = () => [...document.body.querySelectorAll<HTMLElement>("button")].find((b) => /^Create/.test(b.textContent ?? ""));

describe("boost dialog: apply to future campaigns", () => {
  it("offers the tick to an owner", async () => {
    await open();
    expect(q("#boost-apply-future")).not.toBeNull();
    expect(q("[data-testid=future-owner-only]")).toBeNull();
  });

  it("hides the tick from a member and says who can set it, while the per-campaign answer stays", async () => {
    h.role = "editor"; // a real role: editor boosts (the api gate) but cannot set the stored declaration (owner or admin)
    await open();
    expect(q("#boost-apply-future")).toBeNull();
    expect(q("[data-testid=future-owner-only]")?.textContent).toContain("Only an owner or admin can set the declaration for future campaigns");
    expect(q("#boost-not-political")).not.toBeNull();
  });

  it("a member's boost never writes the stored declaration", async () => {
    h.role = "editor"; // a real role: editor boosts (the api gate) but cannot set the stored declaration (owner or admin)
    await open();
    await act(async () => create()!.click());
    await flush();
    expect(h.boost).toHaveBeenCalledTimes(1);
    expect(h.boost.mock.calls[0]![0]).toMatchObject({ notPolitical: true });
    expect(h.updateSettings).not.toHaveBeenCalled();
  });

  it("a 403 from the write shows the api's own sentence, not the incomplete-declaration copy", async () => {
    h.updateSettings.mockRejectedValue(new ApiError("FORBIDDEN", "Only an owner or admin can change the advertising declaration.", 403));
    await open();
    await act(async () => q("#boost-apply-future")!.click());
    await act(async () => create()!.click());
    await flush();
    expect(h.updateSettings).toHaveBeenCalled();
    const [, opts] = h.toastSuccess.mock.calls[0]!;
    expect(opts.description).toContain("Only an owner or admin can change the advertising declaration.");
    expect(opts.description).not.toContain("check your ads declaration");
  });

  it("any other failure keeps the existing copy", async () => {
    h.updateSettings.mockRejectedValue(new ApiError("DECLARATION_INCOMPLETE", "x", 409));
    await open();
    await act(async () => q("#boost-apply-future")!.click());
    await act(async () => create()!.click());
    await flush();
    const [, opts] = h.toastSuccess.mock.calls[0]!;
    expect(opts.description).toContain("check your ads declaration");
  });
});

describe("boost dialog: the currency is the business's, never a USD guess", () => {
  const field = () => document.body.querySelector<HTMLInputElement>("#boost-currency")!;
  it("starts from the business currency (the one /me carries)", async () => {
    h.currency = "GBP";
    await open();
    expect(field().value).toBe("GBP");
  });

  it("★no currency known: the field is EMPTY (not USD) and the boost cannot be created until a currency is picked", async () => {
    h.currency = null;
    await open();
    expect(field().value).toBe("");
    expect((create() as HTMLButtonElement).disabled).toBe(true);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(field(), "aed");
      field().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(field().value).toBe("aed");
    expect((create() as HTMLButtonElement).disabled).toBe(false);
  });
});
