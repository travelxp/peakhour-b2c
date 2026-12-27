// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ApiError } from "@/lib/api";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const m = vi.hoisted(() => ({ replace: vi.fn(), batch: { data: undefined as unknown, isError: false, error: null as unknown, refetch: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "b1" }),
  useRouter: () => ({ replace: m.replace }),
  usePathname: () => "/dashboard/content/repurposed/b1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-repurposed-batch", async (orig) => ({ ...(await orig<typeof import("@/hooks/use-repurposed-batch")>()), useRepurposedBatch: () => m.batch }));
vi.mock("@/components/dashboard/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));

async function render() {
  const { default: Page } = await import("./page");
  const el = document.createElement("div");
  document.body.appendChild(el);
  await act(async () => createRoot(el).render(<Page />));
  return el;
}
afterEach(() => { m.replace.mockReset(); m.batch.data = undefined; m.batch.isError = false; m.batch.error = null; document.body.innerHTML = ""; });

describe("an old reuse-set link", () => {
  it("goes to the Calendar for an approved set", async () => {
    m.batch.data = { status: "approved", create: null };
    await render();
    expect(m.replace).toHaveBeenCalledWith("/dashboard/calendar");
  });
  it("says what happened to a discarded set, and does not navigate", async () => {
    m.batch.data = { status: "discarded", create: null };
    const el = await render();
    expect(el.textContent).toMatch(/discarded/);
    expect(m.replace).not.toHaveBeenCalled();
  });
  it("a 404 or 403 says gone or not yours, with no retry button", async () => {
    for (const status of [404, 403]) {
      m.batch.isError = true;
      m.batch.error = new ApiError("not_found", "no", status);
      const el = await render();
      expect(el.textContent).toMatch(/gone or not yours/);
      expect(el.textContent).not.toMatch(/Try again|Retry/i);
      document.body.innerHTML = "";
    }
  });
  it("any other error keeps the retry", async () => {
    m.batch.isError = true;
    m.batch.error = new ApiError("boom", "no", 500);
    const el = await render();
    expect(el.textContent).not.toMatch(/gone or not yours/);
  });
});
