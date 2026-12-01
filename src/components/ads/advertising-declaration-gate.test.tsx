// @vitest-environment jsdom
/**
 * DC-2 - the declaration is asked for BEFORE a campaign form. The hook reads the api's `declarationStatus`; a create entry point
 * shows the declaration first while it says missing/superseded/incomplete, goes straight to the form when ok, and gates nothing
 * when the field is absent. The dashboard banner needs a connected ads channel AND a not-ok status.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  settings: vi.fn(),
  get: vi.fn(),
  role: "owner" as string,
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: unknown }) => <a href={href}>{children as never}</a>,
}));
vi.mock("@/lib/api", () => ({ api: { get: h.get }, ApiError: class extends Error {} }));
vi.mock("@/lib/api/growth", () => ({ growthApi: { settings: h.settings } }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role }] }),
}));
vi.mock("@/components/ads/advertising-declaration-card", () => ({
  AdvertisingDeclarationCard: () => <div data-testid="declaration-card" />,
}));

import { useAdvertisingDeclarationStatus } from "@/hooks/use-advertising-declaration-status";
import { AdvertisingDeclarationDialog, DeclarationFirst } from "./advertising-declaration-dialog";
import { DeclarationRefusalButton } from "./declaration-refusal-button";
import { AdvertisingDeclarationBanner } from "@/components/dashboard/advertising-declaration-banner";

let root: Root;
let host: HTMLElement;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO;
});
beforeEach(() => {
  h.settings.mockReset();
  h.get.mockReset();
  h.role = "owner";
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

async function mount(node: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
  });
  // Chained reads (settings, then integrations) need a few turns to settle.
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

function Probe() {
  const s = useAdvertisingDeclarationStatus();
  return <p data-testid="probe">{`${s.state}|${s.needsConfirming}|${s.reason ?? ""}`}</p>;
}

const probe = () => document.querySelector("[data-testid=probe]")?.textContent;
const card = () => document.querySelector("[data-testid=declaration-card]");
const form = () => document.querySelector("[data-testid=campaign-form]");

describe("useAdvertisingDeclarationStatus", () => {
  it("reads the api's verdict and its reason", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "superseded", reason: "reworded" } });
    await mount(<Probe />);
    expect(probe()).toBe("superseded|true|reworded");
  });
  it("is unknown, and gates nothing, when the field is absent", async () => {
    h.settings.mockResolvedValue({ settings: {} });
    await mount(<Probe />);
    expect(probe()).toBe("unknown|false|");
  });
  it("is ok when the api says ok", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "ok" } });
    await mount(<Probe />);
    expect(probe()).toBe("ok|false|");
  });
});

describe("DeclarationFirst (the create gate)", () => {
  const child = <div data-testid="campaign-form" />;
  it("shows the declaration, not the form, while it is not ok", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "missing" } });
    await mount(<DeclarationFirst open onOpenChange={() => {}}>{child}</DeclarationFirst>);
    expect(document.body.textContent).toContain("Confirm your advertising declaration");
    expect(card()).not.toBeNull();
    expect(form()).toBeNull();
  });
  it("goes straight to the form when ok", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "ok" } });
    await mount(<DeclarationFirst open onOpenChange={() => {}}>{child}</DeclarationFirst>);
    expect(form()).not.toBeNull();
    expect(card()).toBeNull();
  });
  it("does not gate when the field is absent (the api refusal is the net)", async () => {
    h.settings.mockResolvedValue({ settings: {} });
    await mount(<DeclarationFirst open onOpenChange={() => {}}>{child}</DeclarationFirst>);
    expect(form()).not.toBeNull();
  });
  it("renders nothing while closed", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "missing" } });
    await mount(<DeclarationFirst open={false} onOpenChange={() => {}}>{child}</DeclarationFirst>);
    expect(document.body.textContent).toBe("");
  });
});

describe("AdvertisingDeclarationDialog", () => {
  it("says why a superseded declaration is asked for again", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "superseded" } });
    await mount(<AdvertisingDeclarationDialog open onOpenChange={() => {}} />);
    expect(document.body.textContent).toContain("The wording changed, so your earlier answer can't be used.");
  });
  it("shows a member who can declare instead of a form", async () => {
    h.role = "member";
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "missing" } });
    await mount(<AdvertisingDeclarationDialog open onOpenChange={() => {}} />);
    expect(card()).toBeNull();
    expect(document.body.textContent).toContain("Only an owner or an admin");
  });
});

describe("DeclarationRefusalButton", () => {
  it("opens the same declaration dialog", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "superseded" } });
    await mount(<DeclarationRefusalButton />);
    expect(card()).toBeNull();
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent === "Confirm your declaration")!;
    await act(async () => btn.click());
    expect(card()).not.toBeNull();
  });
});

describe("AdvertisingDeclarationBanner", () => {
  const connected = { integrations: [{ provider: "linkedin_ads", connected: true }] };
  it("shows when an ads channel is connected and the status is not ok", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "superseded" } });
    h.get.mockResolvedValue(connected);
    await mount(<AdvertisingDeclarationBanner />);
    expect(document.body.textContent).toContain("Your advertising declaration needs confirming before new ads can run");
    expect(document.querySelector("a")?.getAttribute("href")).toBe("/dashboard/ads#advertising-declaration");
  });
  it("is hidden with no ads channel connected", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "missing" } });
    h.get.mockResolvedValue({ integrations: [] });
    await mount(<AdvertisingDeclarationBanner />);
    expect(document.body.textContent).toBe("");
  });
  it("is hidden when ok", async () => {
    h.get.mockResolvedValue(connected);
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "ok" } });
    await mount(<AdvertisingDeclarationBanner />);
    expect(document.body.textContent).toBe("");
  });
  it("is hidden when the field is absent", async () => {
    h.get.mockResolvedValue(connected);
    h.settings.mockResolvedValue({ settings: {} });
    await mount(<AdvertisingDeclarationBanner />);
    expect(document.body.textContent).toBe("");
  });
  it("dismisses for the session", async () => {
    h.settings.mockResolvedValue({ settings: {}, declarationStatus: { state: "missing" } });
    h.get.mockResolvedValue(connected);
    await mount(<AdvertisingDeclarationBanner />);
    await act(async () => (document.querySelector("button[aria-label=Dismiss]") as HTMLElement).click());
    expect(document.body.textContent).toBe("");
  });
});
