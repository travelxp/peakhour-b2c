// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { LeadRow } from "@/lib/leads";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ params: new URLSearchParams(), capped: false, rows: [] as unknown[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/leads", useSearchParams: () => h.params }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1" } }) }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useDeskTeam: () => ({ data: undefined }) }));
vi.mock("@/hooks/use-leads", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-leads")>()),
  useLeads: () => ({ rows: h.rows, status: "ok", capped: h.capped, refetch: vi.fn() }),
  useTestLead: () => ({ mutate: vi.fn(), isPending: false, data: undefined }),
  useSiteForm: () => ({ mutate: vi.fn(), isPending: false, data: undefined }),
}));

beforeAll(() => { Element.prototype.getAnimations ??= () => []; });
afterEach(() => { document.body.innerHTML = ""; });

const lead = { id: "l1", name: "Asha", snippet: "interested", source: "form", bucket: "hot", status: "queued", score: 80, qualified: true, createdAt: "2026-12-20T10:00:00Z", clock: null, assignedToId: null, test: false, value: null, item: { _id: "l1" } } as unknown as LeadRow;

async function render() {
  const { LeadsView } = await import("./leads-view");
  const el = document.createElement("div");
  document.body.appendChild(el);
  await act(async () => createRoot(el).render(<LeadsView />));
  return el.textContent ?? "";
}

describe("a lead link that names a lead the page does not hold", () => {
  it("says gone or not yours when every read came back short", async () => {
    h.rows = [lead]; h.capped = false; h.params = new URLSearchParams("item=nope");
    const t = await render();
    expect(t).toContain("This lead is gone or not yours");
    expect(t).not.toContain("not among the newest");
  });
  it("says it may only be older, never gone, when ANY read hit its limit", async () => {
    h.rows = [lead]; h.capped = true; h.params = new URLSearchParams("item=nope");
    const t = await render();
    expect(t).toContain("not among the newest");
    expect(t).not.toContain("gone or not yours");
  });
});
