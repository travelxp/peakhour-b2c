// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import type { NewsletterOverview } from "@/lib/api/newsletter-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * ★THE NEWSLETTER SCREEN READS THE BUSINESS'S ZONE (owner 2026-12-23): it called the raw formatter, which answers in India time for every business (or in the person's old personal zone). A New York business sees New York time.
 */
let zone: { status: "ready" | "pending" | "error"; zone: string | null; unset?: boolean } = { status: "ready", zone: "America/New_York" };
const query = (data: NewsletterOverview) => ({ isPending: false, isError: false, data, refetch: () => {} });
let data: NewsletterOverview;

vi.mock("@/lib/api/newsletter-page", async (orig) => ({ ...(await orig<typeof import("@/lib/api/newsletter-page")>()), useNewsletterOverview: () => query(data) }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ isPending: false, isError: false, data: { channels: [{ key: "beehiiv", name: "Beehiiv", health: "healthy" }] } }) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));
// the person has an OLD personal zone saved: it must be ignored
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { timezone: "Pacific/Auckland" } }, org: null }) }));
vi.mock("@/providers/business-zone-provider", () => ({ useBusinessZoneState: () => zone }));

import { NewsletterOverviewTab } from "./overview";

const base = (over: Partial<NewsletterOverview> = {}): NewsletterOverview => ({
  issues: { total: 26, read: 22, halfRead: 0, unread: 3, cannotRead: 1, noWords: 1 },
  readPeaksEach: 5,
  latest: { id: "i1", title: "Cardamom: the harvest issue", sentAt: "2026-11-04T10:00:00Z", readers: 2140, opened: 1030, openRate: 0.4813 },
  waiting: { ideaId: "idea1", title: "December spice notes", at: "2026-12-21T18:00:00Z" },
  useAgain: [{ id: "i1", title: "Cardamom: the harvest issue", sentAt: "2026-11-04T23:30:00Z", adRating: 8, why: "Posts with people in them do well for you" }],
  notAvailable: { visits: "Not available yet: visits", leads: "Not available yet: leads", sales: "Not available yet: sales" },
  ...over,
});

const mounted: Array<{ host: HTMLDivElement; root: Root }> = [];
function text(): string {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ host, root });
  act(() => root.render(<NewsletterOverviewTab stats={undefined} statsLoading={false} statsError={false} statsFetching={false} onRetryStats={() => {}} onRead={() => {}} reading={false} activeJobId={null} onReuse={() => {}} />));
  return host.textContent ?? "";
}
afterEach(() => {
  for (const m of mounted.splice(0)) {
    act(() => m.root.unmount());
    m.host.remove();
  }
  zone = { status: "ready", zone: "America/New_York" };
});

describe("newsletter overview dates are in the business zone", () => {
  it("the waiting issue goes out at New York time (1:00 pm), not India time (11:30 pm) and not the person's own saved zone", () => {
    data = base();
    const t = text();
    expect(t).toMatch(/goes out .*1:00\s?PM/i);
    expect(t).not.toMatch(/11:30/);
  });
  it("the sent date of a late-evening issue is the New York day (4 Nov), where India's would be 5 Nov", () => {
    data = base();
    const t = text();
    // the field order follows the browser's locale (a person with no date format), so both orders of 4 Nov are accepted
    expect(t).toMatch(/(?<!\d)(0?4\/0?11|0?11\/0?4)\/2026/);
    expect(t).not.toMatch(/(?<!\d)(0?5\/0?11|0?11\/0?5)\/2026/);
  });
  it("a business with no zone reads \"Zone not set\", never India time", () => {
    zone = { status: "ready", zone: null, unset: true };
    data = base();
    const t = text();
    expect(t).toContain("Zone not set");
    expect(t).not.toMatch(/11:30/);
  });
});
