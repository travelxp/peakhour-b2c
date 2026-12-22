import { describe, it, expect } from "vitest";
import {
  connectedAccounts,
  formatStoreMoney,
  homeNeedsGroupRows,
  homeNeedsRows,
  needsYouSummary,
  setupCardMayShow,
  setupDoneCount,
  setupOutstanding,
  setupSteps,
} from "./home-overview";
import { emptyByPillar, type NeedsYouItem } from "@/hooks/use-needs-you";
import type { Integration } from "@/app/(site)/dashboard/integrations/_components/shared";

// Fixtures are typed against the real api types so a field rename breaks here.
const row = (o: Partial<Integration> & Pick<Integration, "provider">): Integration => ({
  name: o.provider,
  category: "x",
  authType: "oauth",
  availability: "available",
  connected: false,
  ...o,
});

describe("connectedAccounts", () => {
  it("lists nothing when the payload is missing or nothing is connected", () => {
    expect(connectedAccounts(undefined)).toEqual([]);
    expect(connectedAccounts([row({ provider: "shopify" }), row({ provider: "x", status: "disconnected" })])).toEqual([]);
  });

  it("lists connected rows, not a hard-coded set", () => {
    const out = connectedAccounts([
      row({ provider: "shopify", name: "Shopify", connected: true, status: "active", account: { externalId: "1", name: "Chai Co" } }),
      row({ provider: "google_business_profile", name: "Google Business Profile", connected: true }),
      row({ provider: "linkedin_content", name: "LinkedIn Content" }),
    ]);
    expect(out.map((a) => a.provider)).toEqual(["google_business_profile", "shopify"]);
    expect(out.find((a) => a.provider === "shopify")).toMatchObject({ accountName: "Chai Co", state: "live" });
  });

  it("lists a broken connection first, flagged for reconnect", () => {
    const out = connectedAccounts([
      row({ provider: "shopify", connected: true, status: "active" }),
      row({ provider: "linkedin_content", name: "LinkedIn Content", connected: false, status: "needs_reauth" }),
    ]);
    expect(out.map((a) => [a.provider, a.state])).toEqual([
      ["linkedin_content", "needs_reconnect"],
      ["shopify", "live"],
    ]);
  });
});

describe("connectedAccounts: Meta", () => {
  const facebook = (o: Partial<Integration> = {}) =>
    row({
      provider: "facebook",
      name: "Facebook",
      connected: true,
      status: "active",
      account: {
        externalId: "1",
        name: "Chai Co login",
        extra: {
          pages: [{ pageName: "Chai Co", instagramAccountId: "ig1", instagramUsername: "chaico" }],
          adAccounts: [{ name: "Chai Ads" }],
        },
      },
      ...o,
    });

  it("lists each connected Meta account on its own, as the Connected accounts page does", () => {
    const out = connectedAccounts([facebook()]);
    expect(out.map((a) => [a.provider, a.name, a.accountName, a.state])).toEqual([
      ["facebook_pages", "Facebook Pages", "Chai Co", "live"],
      ["instagram", "Instagram", "@chaico", "live"],
      ["meta_ads", "Meta Ads", "Chai Ads", "live"],
    ]);
    expect(out.some((a) => a.provider === "facebook")).toBe(false);
  });

  it("omits a Meta account the connection has nothing for", () => {
    const out = connectedAccounts([
      facebook({ account: { externalId: "1", name: "x", extra: { pages: [{ pageName: "Chai Co" }] } } }),
    ]);
    expect(out.map((a) => a.provider)).toEqual(["facebook_pages"]);
  });

  it("flags only the account whose own login is broken", () => {
    const out = connectedAccounts([
      facebook({
        metaConnections: [
          { purpose: null, status: "active" },
          { purpose: "ads", status: "needs_reauth" },
        ],
      }),
    ]);
    expect(out.map((a) => [a.provider, a.state])).toEqual([
      ["meta_ads", "needs_reconnect"],
      ["facebook_pages", "live"],
      ["instagram", "live"],
    ]);
  });

  it("lists only the Meta accounts a broken connection held, with their names", () => {
    const out = connectedAccounts([
      facebook({
        connected: false,
        status: "needs_reauth",
        account: { externalId: "1", name: "Chai Co login", extra: { pages: [{ pageName: "Chai Co" }] } },
      }),
    ]);
    expect(out.map((a) => [a.provider, a.accountName, a.state])).toEqual([
      ["facebook_pages", "Chai Co", "needs_reconnect"],
    ]);
  });

  it("does not list a Meta account that no login serves", () => {
    const out = connectedAccounts([
      facebook({ metaConnections: [{ purpose: "content", status: "active" }] }),
    ]);
    expect(out.map((a) => a.provider)).toEqual(["facebook_pages", "instagram"]);
  });

  it("agrees with the Connected accounts page: same flatten, same connected set", async () => {
    const { flattenMetaIntegration } = await import("./integrations-meta");
    const rows = [facebook(), row({ provider: "shopify", connected: true, status: "active" })];
    const page = flattenMetaIntegration(rows)
      .filter((r) => r.connected)
      .map((r) => r.provider)
      .sort();
    expect(connectedAccounts(rows).map((a) => a.provider).sort()).toEqual(page);
  });
});

const item = (id: string, pillar: NeedsYouItem["pillar"]): NeedsYouItem => ({ id, pillar, kind: "decision", title: id, href: "/x", verb: "Review" });

describe("homeNeedsRows / needsYouSummary", () => {
  it("lists every pillar's rows in Home's order, each keeping its own order", () => {
    const by = emptyByPillar();
    by.account.push(item("a1", "account"));
    by.content.push(item("c1", "content"), item("c2", "content"));
    by.growth.push(item("g1", "growth"));
    by.inbox.push(item("i1", "inbox"));
    expect(homeNeedsRows(by).map((r) => r.id)).toEqual(["g1", "c1", "c2", "i1", "a1"]);
  });

  it("summarises the count and the pillars, and names queues as uncounted", () => {
    const by = emptyByPillar();
    by.growth.push(item("g1", "growth"), item("g2", "growth"));
    by.content.push(item("c1", "content"));
    expect(needsYouSummary(3, by)).toBe("3 decisions across 2 pillars · queues like Inbox and Comments keep their own counts");
    expect(needsYouSummary(1, { ...emptyByPillar(), growth: [item("g1", "growth")] })).toBe("1 decision · queues like Inbox and Comments keep their own counts");
  });

  it("prints ? for an unreadable count, never 0", () => {
    expect(needsYouSummary(null, emptyByPillar())).toMatch(/^\? waiting/);
  });
});

describe("formatStoreMoney", () => {
  it("formats minor units in the store currency, not a hard-coded symbol", () => {
    expect(formatStoreMoney(64200000, "INR", "en-IN")).toMatch(/6,42,000/);
    expect(formatStoreMoney(12345, "GBP", "en-GB")).toContain("£123.45");
    expect(formatStoreMoney(5000, "JPY", "en-US")).toContain("5,000");
  });

  it("falls back to the code for an unknown currency", () => {
    expect(formatStoreMoney(100, "??", "en-US")).toBe("1 ??");
  });
});

describe("setupSteps", () => {
  const known = { hasStore: true, hasAccounts: true, hasLeadTest: null, hasLimits: false, hasTeam: false };

  it("is one list of five, each step once, with the design's order", () => {
    const steps = setupSteps(known);
    expect(steps.map((s) => s.key)).toEqual(["store", "accounts", "leadform", "limits", "team"]);
    expect(new Set(steps.map((s) => s.label)).size).toBe(5);
  });

  it("counts only the steps a read says are done; an unread lead-form check is never counted", () => {
    expect(setupDoneCount(setupSteps(known))).toBe(2);
    expect(setupDoneCount(setupSteps({ hasStore: true, hasAccounts: true, hasLeadTest: null, hasLimits: true, hasTeam: true }))).toBe(4);
    expect(setupSteps(known).find((s) => s.key === "leadform")?.done).toBeNull();
  });

  it("marks the lead-form step done once a test lead was delivered, and not done when none was", () => {
    expect(setupSteps({ ...known, hasLeadTest: true }).find((s) => s.key === "leadform")?.done).toBe(true);
    expect(setupSteps({ ...known, hasLeadTest: false }).find((s) => s.key === "leadform")?.done).toBe(false);
    expect(setupDoneCount(setupSteps({ ...known, hasLeadTest: true }))).toBe(3);
    expect(setupDoneCount(setupSteps({ ...known, hasLeadTest: false }))).toBe(2);
  });

  it("treats an unreadable step as outstanding, not done", () => {
    const steps = setupSteps({ hasStore: null, hasAccounts: null, hasLeadTest: null, hasLimits: null, hasTeam: null });
    expect(setupDoneCount(steps)).toBe(0);
    expect(setupOutstanding(steps)).toBe(true);
  });

  it("links to the new routes", () => {
    const hrefs = setupSteps(known).map((s) => s.href);
    expect(hrefs).toContain("/dashboard/settings/autonomy");
    expect(hrefs).toContain("/dashboard/settings/team");
    expect(hrefs).toContain("/dashboard/leads");
  });
});

describe("homeNeedsGroupRows (NQ)", () => {
  const NOW = new Date("2026-12-06T12:00:00Z");
  it("one row per pillar: pill count, titles joined, \"and N more\", the group verb and link", () => {
    const rows = homeNeedsGroupRows([{ pillar: "content", count: 4, titles: ["Cardamom story", "Hamper teaser", "Pepper news"], more: 1, href: "/dashboard/content/needs-ok", verb: "Review", since: "2026-12-04T12:00:00Z" }], emptyByPillar(), NOW);
    expect(rows).toEqual([{ id: "group:content", title: "Cardamom story, Hamper teaser, Pepper news", meta: "and 1 more · waiting 2 days", verb: "Review", href: "/dashboard/content/needs-ok", pillar: "content", pillarCount: 4 }]);
  });
  it("no \"and more\" and no age when there is none", () => {
    const [r] = homeNeedsGroupRows([{ pillar: "account", count: 1, titles: ["Reconnect X"], more: 0, href: "/dashboard/integrations", verb: "Reconnect" }], emptyByPillar(), NOW);
    expect(r).not.toHaveProperty("meta");
  });
  it("falls back to every deduped row when the api sent no groups", () => {
    const by = emptyByPillar();
    by.growth.push(item("g1", "growth"));
    expect(homeNeedsGroupRows(null, by).map((r) => r.id)).toEqual(["g1"]);
  });
  it("an empty group list is an empty Home list, not the fallback", () => {
    expect(homeNeedsGroupRows([], emptyByPillar())).toEqual([]);
  });
});

describe("homeNeedsGroupRows atLeast (NQ review)", () => {
  it("a group whose count stopped at what was read reads N+ in its pill", () => {
    const [r] = homeNeedsGroupRows([{ pillar: "content", count: 1, titles: ["50+ posts need a fix on Instagram"], more: 0, href: "/h", verb: "Review", atLeast: true }], emptyByPillar(), new Date("2026-12-06T12:00:00Z"));
    expect(r).toMatchObject({ pillarCount: 1, pillarCountAtLeast: true });
  });
});

describe("setupCardMayShow", () => {
  it("waits for the stats, and is true only while onboarding is unfinished", () => {
    expect(setupCardMayShow(undefined)).toBe(false);
    expect(setupCardMayShow({ onboarding: { completed: true } })).toBe(false);
    expect(setupCardMayShow({ onboarding: { completed: false } })).toBe(true);
    expect(setupCardMayShow({})).toBe(true);
  });
});

describe("connectedAccounts: the one publish rule (A3-3)", () => {
  const pages = row({ provider: "facebook_pages", name: "Facebook Pages", connected: true, status: "active" });
  it("lists a Pages login live only when a post can be sent", () => {
    expect(connectedAccounts([pages]).map((a) => a.state)).toEqual(["live"]);
    expect(connectedAccounts([pages], { facebook: { canPublish: true } }).map((a) => a.state)).toEqual(["live"]);
    expect(connectedAccounts([pages], { facebook: { canPublish: false, why: "no_page_chosen" } })).toEqual([]);
    expect(connectedAccounts([pages], { facebook: { canPublish: false, why: "needs_reconnect" } }).map((a) => a.state)).toEqual(["needs_reconnect"]);
  });
});
