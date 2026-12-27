// @vitest-environment jsdom
/**
 * RV-960: the per-Page LinkedIn ad account choice survives in Connected accounts. The api's `connectionAdAccountId` still needs it for older
 * connections with two or more enabled ad accounts; without it boosts and lead-form publishing refuse with "no ad account".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), success: vi.fn(), error: vi.fn(), integrations: vi.fn() }));

vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { pageAdAccount: h.get, setPageAdAccount: h.put } }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  }
  return { ApiError, api: { get: (...a: unknown[]) => h.integrations(...a) } };
});
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("@/components/role-fence", () => ({ RoleFence: ({ children }: { children: unknown }) => <>{children as never}</> }));
// Radix Select does not open in jsdom; a native select keeps the assertion on what is offered and sent.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value?: string; onValueChange: (v: string) => void; children: unknown }) => (
    <select aria-label="Ad account for this Page" value={value ?? ""} onChange={(e) => onValueChange(e.target.value)}>
      {value === undefined ? <option value="">Choose an ad account</option> : null}
      {children as never}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: unknown }) => <>{children as never}</>,
  SelectItem: ({ value, children }: { value: string; children: unknown }) => <option value={value}>{children as never}</option>,
}));

const { LinkedInPageAdAccount } = await import("./linkedin-page-ad-account");
const { ApiError } = await import("@/lib/api");

const TWO = [
  { id: "urn:li:sponsoredAccount:111", name: "Brand A", currency: "INR" },
  { id: "urn:li:sponsoredAccount:222", name: "Brand B", currency: "USD" },
];
const state = (over: Record<string, unknown> = {}) => ({ activePageId: "9001", adAccountId: null, byPage: {}, businessDefaultId: null, accounts: TWO, ...over });

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.get.mockReset();
  h.integrations.mockReset().mockResolvedValue({ integrations: [{ provider: "linkedin_content", account: { extra: { pages: [{ organizationId: "9001", organizationName: "Acme Travel" }] } } }] });
  h.put.mockReset().mockResolvedValue({ pageId: "9001", adAccountId: null });
  h.success.mockReset();
  h.error.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <LinkedInPageAdAccount />
      </QueryClientProvider>,
    );
  });
  // The query cache tells its observers on a zero-delay timer.
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const select = () => container.querySelector("select") as HTMLSelectElement | null;
const change = async (value: string) => {
  await act(async () => {
    const s = select()!;
    s.value = value;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

describe("LinkedInPageAdAccount", () => {
  it("★two enabled accounts and none chosen: offers exactly those accounts, and saves the pick for the active Page", async () => {
    h.get.mockResolvedValue(state());
    await mount();
    expect(container.textContent).toContain("Choose which account Acme Travel spends from");
    expect(container.textContent).toContain("Ad account for Acme Travel");
    expect([...select()!.options].map((o) => o.value)).toEqual(["", TWO[0]!.id, TWO[1]!.id]);
    await change(TWO[1]!.id);
    expect(h.put).toHaveBeenCalledWith("9001", TWO[1]!.id);
    expect(h.success).toHaveBeenCalledWith("Default ad account saved for Acme Travel.");
  });

  it("★the Page's own override can be cleared back to the business default (sent as null)", async () => {
    h.get.mockResolvedValue(state({ adAccountId: TWO[0]!.id, byPage: { "9001": TWO[0]!.id }, businessDefaultId: TWO[1]!.id }));
    await mount();
    expect(select()!.value).toBe(TWO[0]!.id);
    expect(container.textContent).toContain("Use the business default");
    await change("__business_default__");
    expect(h.put).toHaveBeenCalledWith("9001", null);
  });

  it("a Page with no own default shows the business default as chosen", async () => {
    h.get.mockResolvedValue(state({ adAccountId: TWO[1]!.id, businessDefaultId: TWO[1]!.id }));
    await mount();
    expect(select()!.value).toBe("__business_default__");
    expect(container.textContent).toContain("Uses the business default");
  });

  it("a Page whose name is not known falls back to 'this Page'", async () => {
    h.integrations.mockResolvedValue({ integrations: [] });
    h.get.mockResolvedValue(state());
    await mount();
    expect(container.textContent).toContain("Choose which account this Page spends from");
  });

  it("one enabled account is not a choice: a plain line, no control", async () => {
    h.get.mockResolvedValue(state({ accounts: [TWO[0]], adAccountId: TWO[0]!.id }));
    await mount();
    expect(select()).toBeNull();
    expect(container.textContent).toContain("Brand A");
  });

  it("a connection with no Page, or no enabled account, shows nothing", async () => {
    h.get.mockResolvedValue(state({ activePageId: null }));
    await mount();
    expect(container.textContent).toBe("");
    h.get.mockResolvedValue(state({ accounts: [] }));
    await mount();
    expect(container.textContent).toBe("");
  });

  it("a refused save says what the api said, and reloads the list when the account was unticked", async () => {
    h.get.mockResolvedValue(state());
    h.put.mockRejectedValue(new ApiError("AD_ACCOUNT_NOT_IN_BUSINESS", "That ad account is not enabled.", 400));
    await mount();
    await change(TWO[0]!.id);
    expect(h.error).toHaveBeenCalledWith("That ad account is not enabled.");
    expect(h.get.mock.calls.length).toBeGreaterThan(1);
  });

  it("a failed read offers Try again, not nothing", async () => {
    // The read is retried twice (1 s, then 2 s) before it is called failed.
    const boom = () => new ApiError("X", "boom", 500);
    h.get.mockRejectedValueOnce(boom()).mockRejectedValueOnce(boom()).mockRejectedValueOnce(boom()).mockResolvedValue(state());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await mount();
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    } finally {
      vi.useRealTimers();
    }
    expect(container.textContent).toContain("Couldn't load this Page's ad account.");
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
    await act(async () => retry.click());
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(select()).not.toBeNull();
  });
  it("a request that never reached the api (not an ApiError) also says it could not load, never nothing", async () => {
    h.get.mockRejectedValue(new TypeError("Failed to fetch"));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await mount();
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    } finally {
      vi.useRealTimers();
    }
    expect(container.textContent).toContain("Couldn't load this Page's ad account.");
  });
});

describe("where it is mounted", () => {
  it("★in the LinkedIn ads row of Connected accounts, right under the ad accounts Peakhour may use", () => {
    const card = readFileSync(join(__dirname, "integration-row.tsx"), "utf8");
    expect(card).toMatch(/<AdAccountChoice\s+provider="linkedin_ads"[\s\S]*?\/>\s*<LinkedInPageAdAccount \/>/);
    // Ticking accounts reloads the Page's choice, which lists them.
    expect(card).toContain('invalidateQueries({ queryKey: ["linkedin-page-ad-account"] })');
  });
});
