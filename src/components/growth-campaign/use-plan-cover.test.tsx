// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));
const cover = vi.fn();
vi.mock("@/lib/api/campaign-plan", async (orig) => {
  const real = await orig<typeof import("@/lib/api/campaign-plan")>();
  return { ...real, planApi: { ...real.planApi, cover: (id: string) => cover(id) } };
});

const { usePlanCover } = await import("./use-plan-drafts");

/**
 * CAMPNEW round 6 (1), as a rendered hook (round 7): an autosave moves `savedStamp` (part of the key), and while the next stock read loads the page keeps the previous answer, so the stock lines do not
 * flicker. Without `placeholderData: keepPreviousData` the data is undefined in between.
 */
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 5)); });

describe("usePlanCover", () => {
  let root: Root | null = null;
  afterEach(() => { act(() => root?.unmount()); root = null; });

  it("★keeps the previous answer while a new one loads (a save moves the key)", async () => {
    let release: (v: unknown) => void = () => {};
    cover.mockReset();
    cover.mockResolvedValueOnce({ products: [{ id: "p1", title: "Hamper" }] });
    cover.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const seen: Array<{ stamp: number; title?: string; placeholder: boolean }> = [];
    function Probe({ stamp }: { stamp: number }) {
      const q = usePlanCover("plan1", ["p1"], true, stamp);
      const data = q.data as { products?: Array<{ title: string }> } | undefined;
      seen.push({ stamp, title: data?.products?.[0]?.title, placeholder: q.isPlaceholderData });
      return null;
    }
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const el = document.createElement("div");
    root = createRoot(el);
    const draw = (stamp: number) => act(async () => { root!.render(<QueryClientProvider client={qc}><Probe stamp={stamp} /></QueryClientProvider>); });
    await draw(0);
    await flush();
    expect(seen.at(-1)).toMatchObject({ stamp: 0, title: "Hamper" });
    await draw(1);
    // the second read is still pending: the old answer is shown, flagged as a placeholder
    expect(seen.at(-1)).toMatchObject({ stamp: 1, title: "Hamper", placeholder: true });
    release({ products: [{ id: "p1", title: "Hamper 2" }] });
    await flush();
    expect(seen.at(-1)).toMatchObject({ stamp: 1, title: "Hamper 2", placeholder: false });
  });
});
