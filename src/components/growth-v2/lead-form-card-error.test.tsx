// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-960: when the connections read fails, the lead form card says why and offers a retry, instead of an "Edit form" that stays disabled. */
const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: (...a: unknown[]) => h.get(...a) } }));
vi.mock("./lead-forms-panel", () => ({ LeadFormsPanel: () => "LEAD-FORMS-PANEL" }));

const { LeadFormCard } = await import("./lead-form-card");
const { ApiError } = await import("@/lib/api");

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.get.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><LeadFormCard /></QueryClientProvider>); });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const buttons = () => [...container.querySelectorAll("button")];

describe("LeadFormCard when the connections read fails", () => {
  it("★shows the api's reason and a Try again, with no stuck-disabled Edit form; Try again reads again and Edit form returns", async () => {
    h.get.mockRejectedValueOnce(new ApiError("INTEGRATIONS_FAILED", "Couldn't read your connected accounts.", 500)).mockResolvedValue({ integrations: [{ provider: "linkedin_ads", connected: true, status: "active" }] });
    await mount();
    expect(container.textContent).toContain("Couldn't read your connected accounts.");
    expect(buttons().some((b) => b.textContent === "Edit form")).toBe(false);
    await act(async () => buttons().find((b) => b.textContent === "Try again")!.click());
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const edit = buttons().find((b) => b.textContent === "Edit form")!;
    expect(edit.disabled).toBe(false);
  });

  it("a failure that is not the api's still says something", async () => {
    h.get.mockRejectedValue(new Error("network"));
    await mount();
    expect(container.textContent).toContain("could not check your LinkedIn connection");
  });
});
