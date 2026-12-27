import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** A viewer cannot pause an ad (the api refuses it below the editor role): Pause is off with the role note; an editor keeps it. */
const h = vi.hoisted(() => ({ canPause: true as boolean | undefined }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined, isLoading: false }), useMutation: () => ({ mutate: () => {}, isPending: false }), useQueryClient: () => ({ invalidateQueries: () => {} }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "B1" } }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api/campaign-ads", () => ({ campaignAdsApi: { approved: async () => [], add: async () => ({}) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { setStatus: async () => {} } }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => h.canPause }));

const { MetaAdsTab } = await import("./meta-ads-tab");
const detail = { channel: "meta", id: "C1", account: "act_1", adSetId: "111", name: "c", status: "active", current: {}, ads: [{ id: "1", name: "Hamper one", status: "active", effectiveStatus: "ACTIVE" }] } as never;

describe("Meta per-ad Pause and the viewer role", () => {
  it("★a viewer sees Pause disabled and the role note", () => {
    h.canPause = false;
    const html = renderToStaticMarkup(<MetaAdsTab detail={detail} canSpend={false} onChanged={() => {}} />);
    expect(html).toMatch(/aria-label="Pause ad Hamper one"[^>]* disabled=""/);
    expect(html).toContain("Viewers can&#x27;t pause an ad");
  });
  it("an editor (or a role still loading) can pause, with no note", () => {
    for (const can of [true, undefined]) {
      h.canPause = can;
      const html = renderToStaticMarkup(<MetaAdsTab detail={detail} canSpend={false} onChanged={() => {}} />);
      expect(html).not.toMatch(/aria-label="Pause ad Hamper one"[^>]* disabled=""/);
      expect(html).not.toContain("Viewers can&#x27;t pause");
    }
  });
});
