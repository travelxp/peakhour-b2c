// @vitest-environment jsdom
/** The Create page keeps the address's other parameters when the draft's id is added or taken off. */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ replace: vi.fn(), query: "text=Hello&label=Idea", onBatch: undefined as undefined | ((id: string | null) => void) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.query),
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => "/dashboard/content/create",
}));
vi.mock("@/components/content/create/create-workspace", () => ({
  CreateWorkspace: ({ onBatch }: { onBatch: (id: string | null) => void }) => {
    h.onBatch = onBatch;
    return null;
  },
}));
vi.mock("@/components/dashboard/page-shell", () => ({ PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, PageHeader: () => null }));

const { default: Page } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Create page address", () => {
  it("adds and removes only `batch`, leaving `text` and `label` as they were", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Page />));
    h.onBatch!("abc123");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&label=Idea&batch=abc123", { scroll: false });
    h.query = "text=Hello&batch=abc123";
    await act(async () => root.render(<Page />));
    h.onBatch!(null);
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello", { scroll: false });
    act(() => root.unmount());
  });
});
