// @vitest-environment jsdom
/** The Connected accounts page asks for the compact panel: only what needs a look, and nothing when every check passed. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const data = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/lib/api/growth", () => ({ growthApi: { measurementHealth: async () => data.value } }));

const { MeasurementHealthPanel } = await import("./measurement-health-panel");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const resp = (checks: Array<{ id: string; state: string }>) => ({
  period: { days: 28, since: "", until: "" },
  summary: { checked: checks.length, attention: checks.filter((c) => c.state === "attention").length, unmeasurable: 0, headline: "Your numbers need a look" },
  checks: checks.map((c) => ({ ...c, headline: `${c.id} headline`, detail: "detail" })),
});
async function mount(compact: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <MeasurementHealthPanel compact={compact} />
      </QueryClientProvider>,
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("MeasurementHealthPanel compact", () => {
  it("lists only the checks that need a look", async () => {
    data.value = resp([{ id: "alpha", state: "ok" }, { id: "beta", state: "attention" }]);
    await mount(true);
    expect(container.textContent).toContain("beta headline");
    expect(container.textContent).not.toContain("alpha headline");
  });
  it("renders nothing when everything passed", async () => {
    data.value = resp([{ id: "alpha", state: "ok" }]);
    await mount(true);
    expect(container.querySelector('[data-testid="measurement-health-compact"]')).toBeNull();
    expect(container.textContent).toBe("");
  });
  it("the full panel (other pages) still shows a passing check", async () => {
    data.value = resp([{ id: "alpha", state: "ok" }]);
    await mount(false);
    expect(container.textContent).toContain("alpha headline");
  });
});
