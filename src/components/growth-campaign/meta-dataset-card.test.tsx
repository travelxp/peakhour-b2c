// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-960: the dataset card's reads are keyed by business, and choosing where purchases go is an editor's job (as Google's conversion section). */
const h = vi.hoisted(() => ({ role: "owner", businessId: "B1", getSelectedDataset: vi.fn(), listDatasets: vi.fn() }));

vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ business: { _id: h.businessId } }),
  useOptionalAuth: () => ({ business: { _id: h.businessId }, org: { _id: "O1" }, orgs: [{ _id: "O1", role: h.role }] }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/meta-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/meta-ads")>()), metaAdsApi: { getSelectedDataset: h.getSelectedDataset, listDatasets: h.listDatasets, selectDataset: vi.fn() } }));

const { MetaDatasetCard } = await import("./meta-dataset-card");

const ACCOUNTS = [{ id: "act_1", name: "Main", currency: "INR", status: 1 }] as never;
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  h.role = "owner";
  h.businessId = "B1";
  h.getSelectedDataset.mockReset().mockResolvedValue({ selected: null });
  h.listDatasets.mockReset().mockResolvedValue({ datasets: [{ id: "d1", name: "Shop dataset" }] });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount() {
  await act(async () => { root.render(<QueryClientProvider client={client}><MetaDatasetCard accounts={ACCOUNTS} defaultAccountId="act_1" /></QueryClientProvider>); });
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const button = (name: RegExp) => [...container.querySelectorAll("button")].find((b) => name.test(b.textContent ?? "")) as HTMLButtonElement | undefined;

describe("MetaDatasetCard", () => {
  it("★its reads are keyed by the business, so another business never sees this one's dataset", async () => {
    await mount();
    const keys = client.getQueryCache().getAll().map((q) => q.queryKey);
    expect(keys).toContainEqual(["meta-ads-dataset", "B1", "selected"]);
    expect(keys.every((k) => k[0] !== "meta-ads-dataset" || k[1] === "B1")).toBe(true);
    await act(async () => { button(/Choose a dataset/)!.click(); });
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(client.getQueryCache().getAll().map((q) => q.queryKey)).toContainEqual(["meta-ads-dataset", "B1", "list", "act_1"]);
  });

  it("★a viewer cannot choose or change the dataset, and is told why; an editor can", async () => {
    h.role = "viewer";
    await mount();
    expect(button(/Choose a dataset/)!.closest("fieldset")!.disabled).toBe(true);
    expect(container.textContent).toContain("Viewers can't change the conversions dataset");
    act(() => root.unmount());
    container.replaceChildren();
    root = createRoot(container);
    h.role = "editor";
    await mount();
    expect(button(/Choose a dataset/)!.closest("fieldset")!.disabled).toBe(false);
  });
});
