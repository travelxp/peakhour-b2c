// @vitest-environment jsdom
// ★ A brief made for a plan changes that plan's "Made in Studio" list: the list is read again, so the way back shows it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const api = vi.hoisted(() => ({ createBrief: vi.fn(async () => ({ creativeId: "c1", brief: {}, savedPlan: false, warnings: [] })) }));
vi.mock("@/lib/api/creative-studio", async (importOriginal) => ({ ...(await importOriginal<object>()), studioApi: { ...((await importOriginal<{ studioApi: object }>()).studioApi), createBrief: api.createBrief } }));

const { useCreateBrief } = await import("./use-studio-flow");

let root: Root | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; });

async function press(body: Record<string, unknown>) {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, "invalidateQueries");
  function Probe() { const m = useCreateBrief(); return <button type="button" onClick={() => void m.mutateAsync(body as never)} />; }
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
  await act(async () => { document.querySelector("button")!.click(); });
  return spy;
}

describe("useCreateBrief", () => {
  it("a brief made for a plan makes the plan's creatives list read again", async () => {
    const spy = await press({ kind: "image", planId: "a1b2c3d4e5f60718293a4b5c", productIds: [], line: "" });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["plan-creatives"] });
  });
  it("a brief for no plan leaves it alone", async () => {
    const spy = await press({ kind: "image", productIds: [], line: "" });
    expect(spy).not.toHaveBeenCalled();
  });
});
