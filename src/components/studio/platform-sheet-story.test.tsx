// @vitest-environment jsdom
/** The sheet's heading must not name buttons a Story or Reel does not have (Peakhour cannot publish either; owner 2026-12-28). The step bodies are replaced. */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { CreativeView } from "@/lib/api/creative-studio";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-studio", () => ({ useStudioAvailability: () => ({ capabilities: { extend: "off" } }), useStudioPrefs: () => ({ proTools: false }) }));
vi.mock("@/hooks/use-peaks-quote", () => ({ usePeaksQuote: () => ({}) }));
vi.mock("@/components/studio/studio-quote", () => ({ usePeaksLeft: () => null, WhyTheseSizes: () => null }));
vi.mock("@/hooks/use-studio-flow", () => ({
  useConnectedChannels: () => ({ data: ["instagram"] }),
  usePlacements: () => ({ data: [] }),
  useRenderVersions: () => ({}),
  useExtendVersions: () => ({}),
}));
vi.mock("@/lib/studio-publish", async (real) => ({ ...(await real<object>()), makeSizes: async () => ({ ready: [{ id: "v1" }] }) }));
vi.mock("@/components/studio/sizes-step", () => ({ SizesStepView: ({ onContinue }: { onContinue: () => void }) => <button type="button" onClick={onContinue}>go on</button> }));
vi.mock("@/components/studio/post-step", () => ({ PostStep: () => <p>the post step</p> }));
const { PlatformSheet } = await import("./platform-sheet");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it.each([["story", false, "Use this Story"], ["reel", false, "Use this Reel"], ["feed", true, "Post it"]] as const)("★a %s names Post it in the heading: %s", async (format, named, heading) => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const view = { id: "c1", brief: { format }, versions: [] } as unknown as CreativeView;
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><PlatformSheet open onOpenChange={() => {}} view={view} finalId="f1" headline="" canPost /></QueryClientProvider>));
  await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent === "go on")!.click(); });
  const text = document.body.textContent!;
  expect(text).toContain("the post step");
  expect(text.includes("Post it")).toBe(named);
  expect(text).toContain(heading);
  act(() => root.unmount());
  host.remove();
});
