// @vitest-environment jsdom
/** The Create page keeps the address's other parameters when the draft's id is added or taken off. */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ replace: vi.fn(), query: "text=Hello&label=Idea", onBatch: undefined as undefined | ((id: string | null) => void), step: undefined as undefined | { channel: string | null; item: string | null; onItem: (id: string | null) => void; onNew: () => void }, channel: undefined as string | null | undefined }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.query),
  useRouter: () => ({ replace: h.replace }),
  usePathname: () => "/dashboard/content/create",
}));
vi.mock("@/components/content/create/create-workspace", () => ({
  CreateWorkspace: ({ onBatch, channel }: { onBatch: (id: string | null) => void; channel?: string | null }) => {
    h.onBatch = onBatch;
    h.channel = channel;
    return null;
  },
}));
vi.mock("@/components/content/create/tiktok-step", () => ({
  TikTokStep: (p: NonNullable<typeof h.step>) => {
    h.step = p;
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

  it("passes ?channel to the workspace and the TikTok step, and moves the TikTok step in the address while keeping the other parameters", async () => {
    h.query = "text=Hello&channel=tiktok";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Page />));
    expect(h.channel).toBe("tiktok");
    expect(h.step).toMatchObject({ channel: "tiktok", item: null });
    h.step!.onItem("saved9");
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&item=saved9", { scroll: false });
    h.step!.onItem(null);
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello", { scroll: false });
    h.step!.onNew();
    expect(h.replace).toHaveBeenLastCalledWith("/dashboard/content/create?text=Hello&channel=tiktok", { scroll: false });
    act(() => root.unmount());
  });
});
