import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** Running jobs are visible on the simple Make page; the four-step page has its own "Running now". */
let path = "/dashboard/studio";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("@/components/studio/settings-sheet", () => ({ StudioSettingsButton: () => null }));
vi.mock("@/components/studio/studio-strip", () => ({ StudioStrip: () => <div>running strip</div> }));
vi.mock("@/hooks/use-studio-flow", () => ({ useStudioAbilities: () => ({ canMake: true }) }));

const { StudioToolbar } = await import("./studio-toolbar");

describe("the running strip", () => {
  it("shows on the simple page and not on Advanced", () => {
    expect(renderToStaticMarkup(<StudioToolbar />)).toContain("running strip");
    path = "/dashboard/studio/advanced";
    expect(renderToStaticMarkup(<StudioToolbar />)).not.toContain("running strip");
  });
});
