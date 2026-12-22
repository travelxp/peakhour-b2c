import { describe, it, expect } from "vitest";
import {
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
