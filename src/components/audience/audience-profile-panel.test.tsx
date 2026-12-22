// @vitest-environment jsdom
/**
 * GR: "Your business". What needs the person comes first and each item is settled in one press; every fact says how we know it; a viewer reads
 * everything and is offered no control; a failed read is an error with Try again, never an empty page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ getProfile: vi.fn(), correctProfile: vi.fn(), refreshProfile: vi.fn(), role: { value: "owner" } }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role.value }] }) }));
vi.mock("@/lib/api/audiences", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/audiences")>();
  return { ...actual, audiencesApi: { ...actual.audiencesApi, getProfile: h.getProfile, correctProfile: h.correctProfile, refreshProfile: h.refreshProfile } };
});

const { AudienceProfilePanel } = await import("./audience-profile-panel");

const src = (tier: string) => [{ tier, kind: "k" }];
const FIELDS = ["classification.industry", "classification.priceTier", "classification.shopper.ageBands", "decisionMakers", "personas", "icp"].map((field) => ({ field, shape: field.includes("Bands") || ["decisionMakers", "personas", "icp"].includes(field) ? "list" : "scalar", maxLength: 100 }));
const PROFILE = {
  classification: { industry: { value: "Food", confidence: 1, sources: src("stated") }, marketType: { value: "b2c", confidence: 1, sources: src("stated") } },
  icp: [], personas: [], decisionMakers: [], painPoints: [], intentSignals: [], corrections: [], profileVersion: 3, status: "active",
  skillVersions: { understand_business_for_ads: "v1" },
  conflicts: [{ field: "classification.industry", statedValue: "Food", observedValue: "Gifting" }],
};
const RESPONSE = { profile: PROFILE, correctableFields: FIELDS, positioning: { category: "food", subCategory: null, styles: [], priceTier: null, buyingPattern: { value: "repeat", tier: "observed" }, salesChannels: [], shopper: null }, positioningOptions: null };

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const m = new Map<string, string>();
  Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.getProfile.mockReset().mockResolvedValue(RESPONSE);
  h.correctProfile.mockReset().mockResolvedValue({ profile: PROFILE });
  h.refreshProfile.mockReset();
  h.role.value = "owner";
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  await act(async () => {
    root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AudienceProfilePanel afterNeeds={<p>kind-of-business-slot</p>} /></QueryClientProvider>);
  });
  await settle();
}
const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;

describe("Your business", () => {
  it("Needs you comes first: the clash with one press each way, then what is not known", async () => {
    await mount();
    const text = container.textContent!;
    expect(text.indexOf("Needs you")).toBeLessThan(text.indexOf("What you sell"));
    expect(text).toContain("1 to settle · 3 not known");
    expect(text).toContain("You told us Food. Your content says Gifting.");
    expect(button("Change to Gifting")).toBeTruthy();
    expect(button("Keep Food")).toBeTruthy();
    expect(text).toContain("Who signs off a company order?");
    // the kind-of-business card sits after Needs you and before the facts
    expect(text.indexOf("kind-of-business-slot")).toBeGreaterThan(text.indexOf("Needs you"));
    expect(text.indexOf("kind-of-business-slot")).toBeLessThan(text.indexOf("What you sell"));
  });

  it("Change to writes the observed value as the person's own correction", async () => {
    await mount();
    await act(async () => button("Change to Gifting")!.click());
    expect(h.correctProfile).toHaveBeenCalledWith([{ field: "classification.industry", to: "Gifting" }]);
  });

  it("Keep hides the clash, remembers it for this business, and writes nothing", async () => {
    await mount();
    await act(async () => button("Keep Food")!.click());
    expect(h.correctProfile).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("Which trade are you?");
    expect(window.localStorage.getItem("ph.business.kept.b1")).toContain("classification.industry");
  });

  it("every fact says how we know it, in the new words", async () => {
    await mount();
    expect(container.textContent).toContain("Measured · your orders");
    expect(container.textContent).toContain("You told us");
    expect(container.textContent).not.toContain("We inferred");
    expect(container.textContent).toContain("Read my business again");
    expect(container.textContent).toContain("· free");
  });

  it("a viewer reads everything and is offered no control", async () => {
    h.role.value = "viewer";
    await mount();
    expect(container.textContent).toContain("Which trade are you?");
    expect(button("Change to")).toBeUndefined();
    expect(button("Keep")).toBeUndefined();
    expect(button("Add")).toBeUndefined();
    expect(button("Correct")).toBeUndefined();
    expect(button("Read my business")).toBeUndefined();
  });

  it("a failed read is an error with Try again, not an empty page", async () => {
    h.getProfile.mockRejectedValue(new Error("boom"));
    await mount();
    expect(container.textContent).toContain("We couldn't read your business.");
    expect(button("Try again")).toBeTruthy();
    expect(container.textContent).not.toContain("What you sell");
  });

  it("not read yet says so and offers the free read, with the kind of business still on the page", async () => {
    h.getProfile.mockResolvedValue({ ...RESPONSE, profile: null });
    await mount();
    expect(container.textContent).toContain("Peakhour hasn't read your business yet");
    expect(button("Read my business")).toBeTruthy();
    expect(container.textContent).toContain("kind-of-business-slot");
  });

  it("review: focus goes back to the Correct button that opened the editor (the row is not remounted by a re-render)", async () => {
    await mount();
    const correct = container.querySelector('button[aria-label="Correct Trade"]') as HTMLButtonElement;
    expect(correct).toBeTruthy();
    await act(async () => correct.click());
    const cancel = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Cancel") as HTMLButtonElement;
    await act(async () => cancel.click());
    await settle();
    const again = container.querySelector('button[aria-label="Correct Trade"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(again);
    expect(again.isConnected).toBe(true);
  });

  it("review: a clash one press cannot settle is shown with its note and no buttons, never dropped", async () => {
    h.getProfile.mockResolvedValue({ ...RESPONSE, profile: { ...PROFILE, conflicts: [{ field: "classification.styles", statedValue: "Classic", observedValue: "Modern", note: "Two of your last five posts say modern." }] } });
    await mount();
    expect(container.textContent).toContain("Two of your last five posts say modern.");
    expect(button("Change to")).toBeUndefined();
    expect(button("Keep ")).toBeUndefined();
  });

  it("review: values read in the merchant's words, and each fact asks in its own", async () => {
    h.getProfile.mockResolvedValue({ ...RESPONSE, profile: { ...PROFILE, conflicts: [{ field: "classification.marketType", statedValue: "b2c", observedValue: "b2b" }] }, correctableFields: [...FIELDS, { field: "classification.marketType", shape: "scalar", maxLength: 100 }] });
    await mount();
    expect(container.textContent).toContain("Who pays you?");
    expect(container.textContent).not.toContain("Which who pays");
    expect(container.textContent).not.toMatch(/Change to b2b/);
  });

  it("review 2: the kind-of-business slot stays on the page while the read is loading and when it fails", async () => {
    h.getProfile.mockReturnValue(new Promise(() => {}));
    await mount();
    expect(container.textContent).toContain("kind-of-business-slot");
    act(() => root.unmount());
    root = createRoot(container);
    h.getProfile.mockReset().mockRejectedValue(new Error("down"));
    await mount();
    expect(container.textContent).toContain("We couldn't read your business.");
    expect(container.textContent).toContain("kind-of-business-slot");
  });

  it("review 2: Add them opens the editor with the new people added; nothing is saved (a save would restamp the guesses as 'You told us')", async () => {
    h.getProfile.mockResolvedValue({
      ...RESPONSE,
      profile: { ...PROFILE, personas: [{ label: "HR managers", sources: src("inferred") }], conflicts: [{ field: "personas", statedValue: "HR managers", observedValue: "Admin managers" }] },
    });
    await mount();
    await act(async () => button("Add them")!.click());
    expect(h.correctProfile).not.toHaveBeenCalled();
    expect(container.querySelector('button[aria-label="Remove Admin managers"]')).toBeTruthy();
    expect(container.querySelector('button[aria-label="Remove HR managers"]')).toBeTruthy();
  });

  it("review 2: each fact's own evidence detail is shown beside how we know it", async () => {
    h.getProfile.mockResolvedValue({ ...RESPONSE, profile: { ...PROFILE, classification: { ...PROFILE.classification, industry: { value: "Food", confidence: 1, sources: [{ tier: "stated", kind: "k", detail: "Your About page" }] } } } });
    await mount();
    expect(container.textContent).toContain("Your About page");
  });
});
