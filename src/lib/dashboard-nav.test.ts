import { describe, it, expect } from "vitest";
import { mapNeedsYou } from "@/hooks/use-needs-you";
import type { NeedsYouWire } from "@/lib/api/console-home";
import {
  navBadgeAtLeast,
  PILLAR_NAV,
  STUDIO_FEATURE,
  activePillar,
  contentSubs,
  crumbFor,
  growthSubs,
  isPillarActive,
  navBadgeCount,
  navBadgeUnreadable,
  navGroupsFor,
  pillarForPath,
  type NavGroup,
} from "./dashboard-nav";
import { PILLAR_COPY, SUB_COPY, MAX_DESCRIPTION } from "./nav-copy";
import { CHANNEL_HREFS, CHANNEL_PAGES, CONNECT_A_CHANNEL, OLD_COMMENT_HREFS, PLAN_HREFS } from "./content-nav";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { activeTab, nextTabIndex } from "./pillar-tabs";
import { primaryTabs, isTabActive } from "./mobile-tabs";
import { growthNav } from "./growth-v2-nav";

const items = (groups: NavGroup[]) => groups.flatMap((g) => g.items);
const subHrefs = (groups: NavGroup[]) => items(groups).flatMap((i) => i.subItems ?? []).map((s) => s.href);
const DASH = path.join(__dirname, "../app/(site)/dashboard");
/** Where a dashboard href's page file lives. */
const pageFile = (href: string) => path.join(DASH, href.replace("/dashboard", ""), "page.tsx");

/** MAP section A2, written out by hand: group, item, sub-items. The sidebar must be exactly this. */
const MAP_A2: Array<{ group: string; item: [string, string]; subs?: Array<[string, string]> }> = [
  { group: "Today", item: ["Home", "/dashboard/overview"] },
  {
    group: "Today",
    item: ["Inbox", "/dashboard/inbox"],
    subs: [["Conversations", "/dashboard/inbox"], ["What customers ask about", "/dashboard/inbox/asks"], ["Support results", "/dashboard/inbox/results"]],
  },
  { group: "Today", item: ["Leads", "/dashboard/leads"], subs: [["Leads", "/dashboard/leads"], ["Companies paying attention", "/dashboard/leads/companies"]] },
  {
    group: "Grow",
    item: ["Content", "/dashboard/content"],
    subs: [
      ["Home", "/dashboard/content"], ["Plan", "/dashboard/content/plan"], ["Create", "/dashboard/content/create"],
      ["Needs your OK", "/dashboard/content/needs-ok"], ["Comments", "/dashboard/content/comments"], ["Calendar", "/dashboard/calendar"],
      ["Results", "/dashboard/content/results"],
      // the Channels group (a collapsible group in the sidebar; only connected channels are drawn)
      ["LinkedIn", "/dashboard/content/linkedin"], ["Instagram", "/dashboard/content/instagram"], ["Facebook", "/dashboard/content/facebook"],
      ["Threads", "/dashboard/content/threads"], ["X", "/dashboard/content/x"], ["TikTok", "/dashboard/content/tiktok"],
      ["WhatsApp", "/dashboard/content/whatsapp"], ["Newsletter", "/dashboard/content/beehiiv"], ["Connect a channel", "/dashboard/integrations"],
    ],
  },
  { group: "Grow", item: ["Studio", "/dashboard/studio"], subs: [["Make", "/dashboard/studio"], ["Shortlist", "/dashboard/studio/shortlist"], ["What we've learned", "/dashboard/studio/learned"]] },
  {
    group: "Grow",
    item: ["Growth", "/dashboard/growth"],
    subs: [["Home", "/dashboard/growth"], ["Get started", "/dashboard/growth/get-started"], ["Decisions", "/dashboard/growth/decisions"], ["Campaigns", "/dashboard/growth/campaigns"], ["What's working", "/dashboard/growth/working"], ["Goals", "/dashboard/growth/goals"]],
  },
  {
    group: "Store",
    item: ["Commerce", "/dashboard/commerce"],
    subs: [
      ["Home", "/dashboard/commerce"], ["Products", "/dashboard/commerce/products"], ["Stock", "/dashboard/commerce/stock"], ["Pricing", "/dashboard/commerce/pricing"], ["Offers", "/dashboard/commerce/offers"], ["Orders", "/dashboard/commerce/orders"], ["Smart rails", "/dashboard/commerce/rails"],
      ["Product reviews", "/dashboard/commerce/reviews"], ["Shopper assistant", "/dashboard/commerce/assistant"], ["Abandoned carts", "/dashboard/commerce/carts"], ["Promo messages", "/dashboard/commerce/promos"],
    ],
  },
  {
    group: "Store",
    item: ["Presence", "/dashboard/presence"],
    subs: [["Home", "/dashboard/presence"], ["Listing", "/dashboard/presence/listing"], ["Reviews", "/dashboard/presence/reviews"], ["Requests", "/dashboard/presence/requests"]],
  },
  { group: "Store", item: ["Website", "/dashboard/website/traffic"], subs: [["Traffic", "/dashboard/website/traffic"], ["Google search", "/dashboard/website/search"], ["Web pages", "/dashboard/website/pages"]] },
  { group: "Account", item: ["Activity", "/dashboard/activity"] },
  { group: "Account", item: ["Connected accounts", "/dashboard/integrations"] },
  { group: "Account", item: ["Drive", "/dashboard/drive"] },
  { group: "Account", item: ["Peaks", "/dashboard/peaks"] },
  { group: "Account", item: ["Support", "/dashboard/support"] },
  {
    group: "Account",
    item: ["Settings", "/dashboard/settings"],
    // Preferences and WhatsApp are not drawn but stay under Settings (MAP A2 note). Support tickets moved to Support (SU-UI).
    subs: [
      ["General", "/dashboard/settings"], ["Team", "/dashboard/settings/team"], ["Autonomy", "/dashboard/settings/autonomy"], ["Billing", "/dashboard/settings/billing"],
      ["Preferences", "/dashboard/settings/preferences"], ["Peakhour on WhatsApp", "/dashboard/settings/whatsapp"],
    ],
  },
];

describe("the sidebar is the Console map (MAP A2)", () => {
  it("has four groups, in the order Today, Grow, Store, Account", () => {
    expect(PILLAR_NAV.map((g) => g.label)).toEqual(["Today", "Grow", "Store", "Account"]);
  });

  it("has exactly the items and sub-items of the map, in order", () => {
    const actual = PILLAR_NAV.flatMap((g) =>
      g.items.map((i) => ({ group: g.label, item: [i.label, i.href], ...(i.subItems ? { subs: i.subItems.map((s) => [s.label, s.href]) } : {}) })),
    );
    // Growth's sub-items are filled in per mandate state; the pillar list carries the full ("present") list.
    expect(actual).toEqual(MAP_A2);
  });

  it("registers a page for every target route, so no link in the navigation 404s", () => {
    const hrefs = new Set([...items(PILLAR_NAV).map((i) => i.href), ...subHrefs(PILLAR_NAV), ...subHrefs([{ label: "", items: items(navGroupsFor("absent")) }])]);
    for (const h of hrefs) expect(existsSync(pageFile(h)), `${h} has no page.tsx`).toBe(true);
  });

  it("registers the new routes the redesign adds", () => {
    const all = new Set([...items(PILLAR_NAV).map((i) => i.href), ...subHrefs(PILLAR_NAV)]);
    for (const h of [
      "/dashboard/leads", "/dashboard/leads/companies", "/dashboard/inbox/asks", "/dashboard/inbox/results", "/dashboard/content/results", "/dashboard/content/plan",
      "/dashboard/content/comments", "/dashboard/growth/campaigns", "/dashboard/growth/working", "/dashboard/commerce/products", "/dashboard/commerce/stock",
      "/dashboard/commerce/carts", "/dashboard/commerce/promos", "/dashboard/presence/listing", "/dashboard/presence/reviews", "/dashboard/presence/requests",
      "/dashboard/website/traffic", "/dashboard/website/search", "/dashboard/website/pages", "/dashboard/settings/autonomy", "/dashboard/activity",
    ]) expect(all.has(h), h).toBe(true);
    // Ask lives in the header, not the sidebar.
    expect(all.has("/dashboard/ask")).toBe(false);
  });

  it("the campaign builder routes exist (not sidebar entries: the Campaigns tabs and the New campaign button reach them)", () => {
    for (const h of ["/dashboard/growth/campaigns/new", "/dashboard/growth/campaigns/audiences", "/dashboard/growth/campaigns/creatives", "/dashboard/growth/campaigns/tracking"]) {
      expect(existsSync(pageFile(h)), h).toBe(true);
    }
  });

  it("Growth sub-links are the same hrefs, in the same order, as growthNav", () => {
    for (const s of ["present", "absent", "not_built", "unknown"] as const) {
      expect(growthSubs(s).map((g) => g.href)).toEqual(growthNav(s).map((g) => g.href));
    }
  });

  it("before setup Growth shows only Get started and Campaigns", () => {
    expect(growthSubs("absent").map((s) => s.label)).toEqual(["Get started", "Campaigns"]);
  });

  it("keeps every page that still renders at an old route lit under a sidebar entry", () => {
    const groups = navGroupsFor("present");
    const OLD = [
      "/dashboard/strategist", "/dashboard/content/news", "/dashboard/content/seasonal-events", "/dashboard/content/sources", "/dashboard/content/ledger",
      "/dashboard/content/repurposed/abc", "/dashboard/growth/start",
      "/dashboard/commerce/catalog", "/dashboard/commerce/inventory", "/dashboard/commerce/win-back", "/dashboard/commerce/broadcasts", "/dashboard/commerce/knowledge",
      "/dashboard/commerce/channels", "/dashboard/commerce/autopilot", "/dashboard/insights/analytics", "/dashboard/insights/search-console", "/dashboard/pages", "/dashboard/pages/abc",
      "/dashboard/studio/library", "/dashboard/studio/new", "/dashboard/tasks", "/dashboard/presence/review-poster", "/dashboard/presence/edit",
      ...CHANNEL_HREFS, ...OLD_COMMENT_HREFS,
    ];
    for (const href of OLD) expect(activePillar(href, groups), href).toBeDefined();
  });
});

describe("nav copy is complete", () => {
  it("every top-level item has a label and a description", () => {
    for (const i of items(PILLAR_NAV)) {
      expect(PILLAR_COPY[i.href], i.href).toBeDefined();
      expect(i.label).toBe(PILLAR_COPY[i.href].label);
      expect(i.description, i.href).toBe(PILLAR_COPY[i.href].description);
    }
  });

  it("every sub-link has a label and a description", () => {
    // the "+ Connect a channel" entry points at Connected accounts, which has its own copy as a pillar
    for (const s of items(PILLAR_NAV).flatMap((i) => i.subItems ?? []).filter((x) => !x.add)) {
      expect(SUB_COPY[s.href], s.href).toBeDefined();
      expect(s.label).toBe(SUB_COPY[s.href].label);
      expect(s.description, s.href).toBeTruthy();
    }
  });

  it("covers Ask Peakhour, which is in the header and the command menu rather than the sidebar", () => {
    expect(PILLAR_COPY["/dashboard/ask"]).toBeDefined();
  });

  it("keeps descriptions to one short line and labels short", () => {
    for (const c of [...Object.values(PILLAR_COPY), ...Object.values(SUB_COPY)]) {
      expect(c.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
      expect(c.description.length).toBeGreaterThan(10);
      expect(c.label.length).toBeLessThanOrEqual(28);
    }
  });

  it("keeps the old names searchable as aliases on the entry that replaced them", () => {
    expect(SUB_COPY["/dashboard/content/results"].aliases).toContain("Ledger");
    expect(SUB_COPY["/dashboard/content/plan"].aliases).toEqual(expect.arrayContaining(["Strategist", "Industry news", "Holidays & events"]));
    expect(SUB_COPY["/dashboard/commerce"].aliases).toContain("Command Center");
    expect(SUB_COPY["/dashboard/commerce/carts"].aliases).toContain("Win back carts");
    expect(SUB_COPY["/dashboard/commerce/assistant"].aliases).toContain("Knowledge base");
    expect(SUB_COPY["/dashboard/settings/autonomy"].aliases).toContain("Autopilot");
    expect(SUB_COPY["/dashboard/growth/campaigns"].aliases).toContain("Ad campaigns");
  });

  it("a legacy entry names a route that still renders; the sidebar never uses one", () => {
    const side = new Set([...items(PILLAR_NAV).map((i) => i.href), ...subHrefs(PILLAR_NAV)]);
    for (const [href, c] of Object.entries({ ...PILLAR_COPY, ...SUB_COPY })) {
      if (c.legacy) {
        expect(existsSync(pageFile(href)), `${href} is marked legacy but has no page: delete the entry`).toBe(true);
        expect(side.has(href), href).toBe(false);
      }
    }
  });

  it("no two sub-links in one pillar share a label", () => {
    for (const i of items(navGroupsFor("absent"))) {
      const labels = (i.subItems ?? []).map((s) => s.label);
      expect(new Set(labels).size, i.href).toBe(labels.length);
    }
  });
});

describe("the Content nav", () => {
  const content = () => items(PILLAR_NAV).find((i) => i.href === "/dashboard/content")!.subItems!;

  it("lights Plan for each of the four pre-redesign planning pages", () => {
    for (const href of PLAN_HREFS) expect(activeTab(href, content())?.label, href).toBe("Plan");
    expect(activeTab("/dashboard/strategist/abc123", content())?.label).toBe("Plan");
    expect(PLAN_HREFS).toHaveLength(4);
  });

  it("lights Comments for the two old comment pages, not Home", () => {
    for (const href of OLD_COMMENT_HREFS) expect(activeTab(href, content())?.label, href).toBe("Comments");
  });

  it("lights each channel's own entry for its page and for a page below it", () => {
    for (const c of CHANNEL_PAGES) {
      expect(activeTab(c.href, content())?.label, c.href).toBe(c.name);
      expect(activeTab(`${c.href}/anything`, content())?.label, c.href).toBe(c.name);
    }
  });

  it("the Channels group sits last in Content's list, ends with '+ Connect a channel', and that entry never decides the active page", () => {
    const subs = contentSubs();
    const grouped = subs.filter((s) => s.group === "Channels");
    expect(grouped.map((s) => s.label)).toEqual([...CHANNEL_PAGES.map((c) => c.name), "Connect a channel"]);
    expect(subs.slice(-grouped.length)).toEqual(grouped);
    expect(grouped.at(-1)).toMatchObject({ add: true, href: CONNECT_A_CHANNEL });
    // Connected accounts stays its own pillar, not a Content page
    expect(activePillar(CONNECT_A_CHANNEL, navGroupsFor("present"))?.label).toBe("Connected accounts");
    expect(crumbFor(CONNECT_A_CHANNEL, navGroupsFor("present"))).toEqual(["Connected accounts"]);
  });

  it("names the group in the header crumb: Content, Channels, then the channel", () => {
    const groups = navGroupsFor("present");
    expect(crumbFor("/dashboard/content/linkedin", groups)).toEqual(["Content", "Channels", "LinkedIn"]);
    expect(crumbFor("/dashboard/content/beehiiv", groups)).toEqual(["Content", "Channels", "Newsletter"]);
    expect(crumbFor("/dashboard/content/results", groups)).toEqual(["Content", "Results"]);
  });

  it("lists a channel only while its provider is connected", () => {
    const offered = (connected: string[]) => contentSubs().filter((s) => s.group === "Channels" && (s.add || !s.provider || connected.includes(s.provider))).map((s) => s.label);
    expect(offered([])).toEqual(["Connect a channel"]);
    expect(offered(["linkedin_content", "x"])).toEqual(["LinkedIn", "X", "Connect a channel"]);
  });

  it("Results lights for the old ledger, Needs your OK for a reuse set, Calendar for its sub-pages", () => {
    expect(activeTab("/dashboard/content/ledger", content())?.label).toBe("Results");
    expect(activeTab("/dashboard/content/repurposed/abc", content())?.label).toBe("Needs your OK");
    expect(activeTab("/dashboard/content/needs-ok", content())?.label).toBe("Needs your OK");
    expect(activeTab("/dashboard/calendar/recurring", content())?.label).toBe("Calendar");
  });

  it("leaves no content page reachable only by typing its URL", () => {
    const dirs = readdirSync(path.join(DASH, "content"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("_") && existsSync(path.join(DASH, "content", d.name, "page.tsx")))
      .map((d) => d.name);
    expect(dirs.length).toBeGreaterThan(8);
    for (const name of dirs) {
      expect(activeTab(`/dashboard/content/${name}`, content()), name).toBeDefined();
    }
  });

  it("no longer carries the hidden Auto-publish page", () => {
    expect(existsSync(path.join(DASH, "content/autopilot"))).toBe(false);
    expect(content().some((s) => s.href.includes("autopilot"))).toBe(false);
  });
});

describe("pillar tabs", () => {
  const settings = items(PILLAR_NAV).find((i) => i.href === "/dashboard/settings")!.subItems!;
  const growth = growthSubs("present");

  it("lights exactly the longest match: Team, not General", () => {
    expect(activeTab("/dashboard/settings/team", settings)?.href).toBe("/dashboard/settings/team");
    expect(activeTab("/dashboard/settings", settings)?.href).toBe("/dashboard/settings");
  });

  it("lights nothing outside the pillar", () => {
    expect(activeTab("/dashboard/inbox", settings)).toBeUndefined();
  });

  it("lights Campaigns on the pages that became its tabs (the old routes only redirect)", () => {
    expect(activeTab("/dashboard/growth/campaigns/tracking", growth)?.href).toBe("/dashboard/growth/campaigns");
    expect(activeTab("/dashboard/growth/campaigns/audiences/abc", growth)?.href).toBe("/dashboard/growth/campaigns");
    expect(activeTab("/dashboard/growth/campaigns/creatives", growth)?.href).toBe("/dashboard/growth/campaigns");
  });

  it("a nested Goals page lights Goals, not Home", () => {
    expect(activeTab("/dashboard/growth/goals", growth)?.href).toBe("/dashboard/growth/goals");
  });

  it("finds the pillar only for multi-page pillars", () => {
    const g = navGroupsFor("present");
    expect(pillarForPath("/dashboard/strategist", g)?.href).toBe("/dashboard/content");
    expect(pillarForPath("/dashboard/commerce/pricing", g)?.href).toBe("/dashboard/commerce");
    expect(pillarForPath("/dashboard/settings/billing", g)?.href).toBe("/dashboard/settings");
    expect(pillarForPath("/dashboard/insights/search-console", g)?.href).toBe("/dashboard/website/traffic");
    expect(pillarForPath("/dashboard/drive", g)).toBeUndefined();
    expect(pillarForPath("/dashboard/activity", g)).toBeUndefined();
  });

  it("arrow keys wrap and Home/End jump", () => {
    expect(nextTabIndex(0, 4, "ArrowLeft")).toBe(3);
    expect(nextTabIndex(3, 4, "ArrowRight")).toBe(0);
    expect(nextTabIndex(2, 4, "Home")).toBe(0);
    expect(nextTabIndex(1, 4, "End")).toBe(3);
    expect(nextTabIndex(1, 4, "a")).toBeUndefined();
    expect(nextTabIndex(0, 0, "ArrowRight")).toBeUndefined();
  });
});

describe("Studio in the navigation", () => {
  it("sits between Content and Growth in Grow, gated and hidden (not locked) for an org without it", () => {
    const grow = PILLAR_NAV.find((g) => g.label === "Grow")!.items.map((i) => i.href);
    expect(grow).toEqual(["/dashboard/content", "/dashboard/studio", "/dashboard/growth"]);
    const studio = items(PILLAR_NAV).find((i) => i.href === "/dashboard/studio")!;
    expect(studio.feature).toBe(STUDIO_FEATURE);
    expect(studio.hideWhenLocked).toBe(true);
    expect(studio.subItems!.map((s) => s.label)).toEqual(["Make", "Shortlist", "What we've learned"]);
  });

  it("the pillar is named Studio even though its first sub-item (same href) is Make", () => {
    expect(PILLAR_COPY["/dashboard/studio"].label).toBe("Studio");
    expect(SUB_COPY["/dashboard/studio"].label).toBe("Make");
  });

  it("a Studio page lights the Studio sub-items; the retired Library and the brief page light Make", () => {
    const g = navGroupsFor("present");
    expect(pillarForPath("/dashboard/studio/shortlist", g)?.href).toBe("/dashboard/studio");
    const studio = pillarForPath("/dashboard/studio/new", g)!;
    expect(activeTab("/dashboard/studio/new", studio.subItems!)?.href).toBe("/dashboard/studio");
    expect(activeTab("/dashboard/studio/library", studio.subItems!)?.href).toBe("/dashboard/studio");
  });
});

describe("which pillar is active, the crumb, and the counts", () => {
  const g = navGroupsFor("present");

  it("shows sub-items for the active pillar only", () => {
    const content = items(g).find((i) => i.href === "/dashboard/content")!;
    const inbox = items(g).find((i) => i.href === "/dashboard/inbox")!;
    expect(isPillarActive("/dashboard/content/needs-ok", content)).toBe(true);
    expect(isPillarActive("/dashboard/content/needs-ok", inbox)).toBe(false);
    expect(isPillarActive("/dashboard/calendar", content)).toBe(true);
    expect(isPillarActive("/dashboard/tasks", items(g).find((i) => i.href === "/dashboard/activity")!)).toBe(true);
  });

  it("finds the pillar by the longest prefix", () => {
    expect(activePillar("/dashboard/growth/campaigns/new/plan", g)?.label).toBe("Growth");
    expect(activePillar("/dashboard/presence/review-poster", g)?.label).toBe("Presence");
    expect(activePillar("/dashboard/pages/abc", g)?.label).toBe("Website");
    expect(activePillar("/dashboard/ask", g)).toBeUndefined();
  });

  it("builds the crumb: pillar alone on its home, Pillar > Page elsewhere", () => {
    expect(crumbFor("/dashboard/overview", g)).toEqual(["Home"]);
    expect(crumbFor("/dashboard/content", g)).toEqual(["Content"]);
    expect(crumbFor("/dashboard/leads", g)).toEqual(["Leads"]);
    expect(crumbFor("/dashboard/growth", g)).toEqual(["Growth"]);
    expect(crumbFor("/dashboard/content/needs-ok", g)).toEqual(["Content", "Needs your OK"]);
    expect(crumbFor("/dashboard/inbox", g)).toEqual(["Inbox", "Conversations"]);
    expect(crumbFor("/dashboard/studio", g)).toEqual(["Studio", "Make"]);
    expect(crumbFor("/dashboard/settings/autonomy", g)).toEqual(["Settings", "Autonomy"]);
    expect(crumbFor("/dashboard/website/search", g)).toEqual(["Website", "Google search"]);
    expect(crumbFor("/dashboard/drive", g)).toEqual(["Drive"]);
    expect(crumbFor("/dashboard/nowhere", g)).toEqual([]);
  });

  it("the Needs your OK badge is the page's own list count when the api sends it, else the content slice", () => {
    const needs = { byPillar: { content: [1, 2, 3] }, alsoWaiting: { inbox: null, leads: null, comments: null } };
    expect(navBadgeCount("content-needs-ok", { ...needs, needsOkCount: 7 })).toBe(7);
    expect(navBadgeCount("content-needs-ok", { ...needs, needsOkCount: 0 })).toBeNull(); // the page lists none: no badge, even though fixes still count in the header
    expect(navBadgeCount("content-needs-ok", { ...needs, needsOkCount: null })).toBeNull(); // no list count: no badge, never a row count under a drafts sentence
  });

  it("a person who does not look after Content has NO Needs your OK badge (hidden), not the content slice", () => {
    const needs = { byPillar: { content: [1, 2, 3] }, alsoWaiting: { inbox: null, leads: null, comments: null } };
    expect(navBadgeCount("content-needs-ok", { ...needs, needsOkCount: null, needsOkHidden: true })).toBeNull();
  });

  it("★A PERSON OUTSIDE CONTENT READS THE API'S COUNT, which sums the fixes' counts and keeps 'at least': a fix row of 50 is 50+, never one row", () => {
    const rows = [{ kind: "fix", count: 50, atLeast: true }];
    const needs = { byPillar: { content: rows }, alsoWaiting: { inbox: null, leads: null, comments: 2 }, needsOkHidden: true as const, contentWaiting: 50, contentWaitingAtLeast: true };
    expect(navBadgeCount("content", needs)).toBe(52);
    expect(navBadgeAtLeast("content", needs)).toBe(true);
    expect(navBadgeCount("content-needs-ok", { ...needs, needsOkCount: null })).toBeNull();
    // the api could not read it: no badge, never a count of the rows the page holds
    expect(navBadgeCount("content", { ...needs, contentWaiting: null, alsoWaiting: { inbox: null, leads: null, comments: null } })).toBeNull();
  });

  it("★A QUEUE THIS PERSON DOES NOT LOOK AFTER SHOWS NO BADGE and its count is left out of the Content sum (Settings > Team)", () => {
    const needs = { byPillar: { content: [1] }, alsoWaiting: { inbox: 4, leads: 3, comments: 5 }, alsoWaitingAtLeast: { inbox: true as const, leads: true as const, comments: true as const }, contentWaiting: 22 };
    const hide = (...q: Array<"inbox" | "leads" | "comments">) => ({ ...needs, alsoWaitingHidden: q });
    expect(navBadgeCount("inbox", hide("inbox"))).toBeNull();
    expect(navBadgeCount("leads", hide("leads"))).toBeNull();
    expect(navBadgeCount("content-comments", hide("comments"))).toBeNull();
    expect(navBadgeCount("content", hide("comments"))).toBe(22); // not 27: the hidden comments are not summed
    expect(navBadgeAtLeast("content", hide("comments"))).toBe(false);
    expect(navBadgeAtLeast("content-comments", hide("comments"))).toBe(false);
    expect(navBadgeAtLeast("inbox", hide("inbox"))).toBe(false);
    expect(navBadgeAtLeast("leads", hide("leads"))).toBe(false);
    // the queues a person holds still show
    expect(navBadgeCount("inbox", hide("leads"))).toBe(4);
    expect(navBadgeCount("leads", hide("inbox"))).toBe(3);
    expect(navBadgeCount("content", hide("inbox"))).toBe(27);
    expect(navBadgeCount("inbox", needs)).toBe(4);
  });
  it("★A COMMENTS COUNT THAT COULD NOT BE READ MAKES THE CONTENT BADGE UNKNOWN (null), never a sum with 0; hidden comments are the exception", () => {
    const base = { byPillar: { content: [1] }, contentWaiting: 22 };
    expect(navBadgeCount("content", { ...base, alsoWaiting: { inbox: null, leads: null, comments: null } })).toBeNull();
    expect(navBadgeCount("content", { ...base, alsoWaiting: { inbox: null, leads: null, comments: null }, alsoWaitingHidden: ["comments"] })).toBe(22);
    expect(navBadgeCount("content", { ...base, alsoWaiting: { inbox: null, leads: null, comments: 3 } })).toBe(25);
  });
  it("counts: never a 0 and never a guess", () => {
    const needs = {
      byPillar: { content: [1, 2, 3], growth: [1, 2], studio: [1], commerce: [1] },
      alsoWaiting: { inbox: 4, leads: null, comments: 5 },
    };
    const withList = { ...needs, needsOkCount: 20, contentWaiting: 22 };
    expect(navBadgeCount("content", withList)).toBe(27); // the api's ONE content count (22: the 20-row queue + 2 fixes outside it) + 5 comments
    expect(navBadgeCount("content", { ...needs, needsOkCount: 20, contentWaiting: null })).toBeNull(); // unreadable: no number, never the part we have
    expect(navBadgeCount("content-needs-ok", withList)).toBe(20);
    // a capped source: the badge says "at least", never the capped number as exact
    expect(navBadgeAtLeast("content", withList)).toBe(false);
    expect(navBadgeAtLeast("content", { ...withList, contentWaitingAtLeast: true })).toBe(true);
    expect(navBadgeAtLeast("inbox", { ...needs, alsoWaitingAtLeast: { inbox: true } })).toBe(true);
    expect(navBadgeAtLeast("growth", { ...needs, contentWaitingAtLeast: true })).toBe(false);
    expect(navBadgeCount("content-comments", needs)).toBe(5);
    expect(navBadgeCount("growth", needs)).toBe(2);
    expect(navBadgeCount("growth-decisions", needs)).toBe(2);
    // A5-19: the Presence badges carry the api's ONE change row's count (not the number of rows, and not other presence rows). The fixture goes THROUGH mapNeedsYou, as the app does.
    const through = (presence: unknown[], sources: Record<string, boolean> = { summary: true, attention: true, needsOk: true, presence: true }) =>
      mapNeedsYou({ total: 1, byPillar: { presence }, alsoWaiting: { inbox: 0, leads: 0, comments: 0, googleReviews: 0 }, alsoWaitingReasons: {}, alsoWaitingAtLeast: {}, sources, generatedAt: "2026-12-05T12:00:00Z" } as unknown as NeedsYouWire, false, new Date("2026-12-05T12:00:00Z"));
    const change = (extra: Record<string, unknown> = {}) => ({ id: "presence:changes", pillar: "presence", kind: "decision", title: "T", href: "/dashboard/presence/requests", verb: "Review change", since: null, ...extra });
    const other = { id: "alert:presence_listing", pillar: "presence", kind: "fix", title: "x", href: "/h", verb: "Fix", since: null };
    const three = through([change({ count: 3 }), other]);
    expect(navBadgeCount("presence-requests", three)).toBe(3);
    expect(navBadgeCount("presence", three)).toBe(3); // the collapsed pillar shows the same waiting count
    expect(navBadgeCount("presence", through([other]))).toBeNull();
    expect(navBadgeCount("presence", through([change()]))).toBe(1); // one change: a plain row with no count
    expect(navBadgeAtLeast("presence", through([change({ count: 1000, atLeast: true })]))).toBe(true);
    expect(navBadgeAtLeast("presence", three)).toBe(false);
    // holiday hours are their own row (the api splits them as Do next does): the badge adds the two rows
    const holiday = { ...change({ count: 2 }), id: "presence:holiday-hours" };
    expect(navBadgeCount("presence-requests", through([change({ count: 3 }), holiday]))).toBe(5);
    expect(navBadgeCount("presence", through([holiday]))).toBe(2);
    expect(navBadgeAtLeast("presence", through([change({ count: 3 }), { ...holiday, atLeast: true }]))).toBe(true);
    // the api could not read them (sources.presence false): the badge says so, it is not hidden and not 0
    const unreadable = through([], { summary: true, attention: true, needsOk: true, presence: false });
    expect(navBadgeUnreadable("presence", unreadable)).toBe(true);
    expect(navBadgeUnreadable("presence-requests", unreadable)).toBe(true);
    expect(navBadgeUnreadable("presence", three)).toBe(false);
    expect(navBadgeUnreadable("presence", through([], { summary: true, attention: true, needsOk: true }))).toBe(false); // an editor is not asked: nothing to say
    expect(navBadgeUnreadable("growth", unreadable)).toBe(false);
    expect(navBadgeCount("presence-requests", needs)).toBeNull();
    expect(navBadgeCount("studio", needs)).toBe(1);
    expect(navBadgeCount("inbox", needs)).toBe(4);
    expect(navBadgeCount("leads", needs)).toBeNull(); // unreadable: no badge, not 0
    expect(navBadgeCount("running-jobs", needs)).toBeNull();
    expect(navBadgeCount("growth", { byPillar: {}, alsoWaiting: { inbox: 0, leads: 0, comments: 0 } })).toBeNull();
  });
});

describe("mobile bottom bar", () => {
  const tabs = () => primaryTabs({ homeHref: "/dashboard/overview" });
  const labelOf = (t: ReturnType<typeof primaryTabs>[number]) => t.shortLabel ?? PILLAR_COPY[t.copyHref].label;

  it("is Home, Inbox, Content, Growth (More is added by the bar): Growth never drops off, for a Commerce org too", () => {
    expect(tabs().map((t) => t.key)).toEqual(["home", "inbox", "content", "growth"]);
  });

  it("never reads Shop, and Studio is not a cell", () => {
    expect(tabs().map(labelOf)).not.toContain("Shop");
    expect(tabs().map((t) => t.key)).not.toContain("studio");
  });

  it("every bar destination has nav copy", () => {
    for (const t of tabs()) {
      expect(PILLAR_COPY[t.copyHref], t.key).toBeDefined();
    }
  });

  it("lights Content for its sub-pages, and Growth for Campaigns", () => {
    const t = tabs();
    expect(isTabActive("/dashboard/strategist", t[2])).toBe(true);
    expect(isTabActive("/dashboard/contentious", t[2])).toBe(false);
    expect(isTabActive("/dashboard/growth/campaigns", t[3])).toBe(true);
  });
});

describe("no two destinations share a label where a merchant sees them together", () => {
  it("the command menu list", async () => {
    const { ENTRIES } = await import("@/components/molecules/command-menu-dialog");
    const labels = ENTRIES.map((e) => e.label);
    const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
    expect(dupes).toEqual([]);
  });

  it("the sidebar's top level, and each pillar's sub-list, in every Growth state", () => {
    for (const s of ["present", "absent", "not_built", "unknown"] as const) {
      const all = items(navGroupsFor(s));
      const top = all.map((i) => i.label);
      expect(new Set(top).size, `top level (${s})`).toBe(top.length);
      for (const i of all) {
        const labels = (i.subItems ?? []).map((x) => x.label);
        expect(new Set(labels).size, `${i.href} (${s})`).toBe(labels.length);
      }
    }
  });

  it("the sidebar as a whole: a label may repeat only as a pillar's own first page (Home, Leads) or its pillar name", () => {
    const labels = items(navGroupsFor("absent")).flatMap((i) => [i.label, ...(i.subItems ?? []).filter((s) => s.href !== i.href).map((s) => s.label)]);
    const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
    // "Reviews" (Presence) and "Product reviews" (Commerce) differ on purpose; nothing else may repeat.
    expect(dupes).toEqual([]);
  });

  it("the mobile bar", () => {
    const labels = [...primaryTabs({ homeHref: "/dashboard/overview" }).map((t) => t.shortLabel ?? PILLAR_COPY[t.copyHref].label), "More"];
    expect(new Set(labels).size).toBe(labels.length);
  });
});
