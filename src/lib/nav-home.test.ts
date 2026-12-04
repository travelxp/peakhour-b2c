import { describe, it, expect, vi } from "vitest";
import { funnelNav, type NavGroupLike } from "./nav-home";

/**
 * ★★THE RULE UNDER TEST IS "NOTHING IS REMOVED". The plan's instruction for the
 * navigation collapse is "the tool screens KEPT and demoted rather than
 * removed", and the way that breaks is not a crash: a destination simply stops
 * appearing, in a navigation nobody has switched on, so nothing fails and
 * nobody notices until somebody does switch it on and a pillar is gone.
 *
 * A hand-written second list would do that the first time a pillar was added.
 * The partition cannot, and these are what say so.
 */

interface Item {
  href: string;
  label: string;
}

const pillars: NavGroupLike<Item>[] = [
  {
    label: "",
    items: [
      { href: "/dashboard/overview", label: "Overview" },
      { href: "/dashboard/integrations", label: "Integrations" },
      { href: "/dashboard/inbox", label: "Inbox" },
      { href: "/dashboard/content", label: "Content" },
      { href: "/dashboard/growth", label: "Growth" },
      { href: "/dashboard/commerce", label: "Commerce" },
      { href: "/dashboard/presence", label: "Presence" },
      { href: "/dashboard/insights/analytics", label: "Insights" },
      { href: "/dashboard/tasks", label: "Tasks" },
      // Drive (plan DR2): top level, directly above Peaks, and it has no funnel question of its own.
      { href: "/dashboard/drive", label: "Drive" },
      { href: "/dashboard/peaks", label: "Peaks" },
      { href: "/dashboard/settings", label: "Settings" },
    ],
  },
];

const home: Item = { href: "/dashboard/pulse", label: "Pulse" };

const hrefs = (groups: NavGroupLike<Item>[]) => groups.flatMap((g) => g.items).map((i) => i.href);

describe("funnelNav", () => {
  it("★★keeps every pillar destination, exactly once", () => {
    const out = hrefs(funnelNav(pillars, home));
    for (const href of hrefs(pillars)) {
      expect(out).toContain(href);
      expect(out.filter((h) => h === href)).toHaveLength(1);
    }
  });

  it("keeps Drive once, in the tail, directly above Peaks", () => {
    const out = funnelNav(pillars, home);
    const all = hrefs(out);
    expect(all.filter((h) => h === "/dashboard/drive")).toHaveLength(1);
    const tail = out[out.length - 1].items.map((i) => i.href);
    expect(tail.indexOf("/dashboard/drive")).toBeGreaterThanOrEqual(0);
    expect(tail.indexOf("/dashboard/peaks")).toBe(tail.indexOf("/dashboard/drive") + 1);
  });

  it("★★sweeps a destination it has never heard of into the tail rather than losing it", () => {
    // The failure a second hand-written list would produce, the first time a
    // pillar was added: the new screen is simply absent, and nothing says so.
    const withNew: NavGroupLike<Item>[] = [
      { label: "", items: [...pillars[0].items, { href: "/dashboard/brand-new", label: "New" }] },
    ];
    const out = funnelNav(withNew, home);
    expect(hrefs(out)).toContain("/dashboard/brand-new");
    // In the TAIL — unassigned means demoted, never promoted into a funnel
    // heading it was never assigned to.
    expect(out[out.length - 1].items.map((i) => i.href)).toContain("/dashboard/brand-new");
  });

  it("leads with the home screen, then the two prerequisites", () => {
    // Connecting is the prerequisite for every answer below it, and a customer
    // waiting on a reply outranks any question about reach.
    const out = funnelNav(pillars, home);
    expect(out[0].label).toBe("");
    expect(out[0].items.map((i) => i.href)).toEqual([
      "/dashboard/pulse",
      "/dashboard/integrations",
      "/dashboard/inbox",
    ]);
  });

  it("★demotes Overview into the tail rather than deleting it", () => {
    // ★THE WHOLE OF S4-4, AND ITS LIMIT. Overview stops being the first thing a
    // merchant sees; it does not stop existing, because its setup and discovery
    // content has nowhere else to live yet.
    const out = funnelNav(pillars, home);
    expect(out[0].items.map((i) => i.href)).not.toContain("/dashboard/overview");
    expect(out[out.length - 1].items.map((i) => i.href)).toContain("/dashboard/overview");
  });

  it("groups the pillars under the funnel questions", () => {
    const out = funnelNav(pillars, home);
    const byLabel = Object.fromEntries(out.map((g) => [g.label, g.items.map((i) => i.href)]));
    expect(byLabel.Found).toEqual(["/dashboard/presence"]);
    expect(byLabel.Chosen).toEqual(["/dashboard/content", "/dashboard/growth"]);
    expect(byLabel.Convinced).toEqual([
      "/dashboard/insights/analytics",
      "/dashboard/commerce",
    ]);
  });

  it("★has no BOUGHT heading, which is a finding rather than an omission", () => {
    // The other three questions each have tools behind them; the fourth has
    // none — its answer is a figure on the home screen and there is nothing to
    // navigate to. A heading over Commerce would imply Commerce answers "what
    // was it worth", which it does not.
    expect(funnelNav(pillars, home).map((g) => g.label)).not.toContain("Bought");
  });

  it("★passes items through BY REFERENCE, so icons, subitems and gates survive", () => {
    // The real items carry entitlement keys, upsell copy, badge renderers and
    // up to eight subitems. A partition that rebuilt them would drop whichever
    // field it forgot, and the loss would show only under the flag.
    const out = funnelNav(pillars, home);
    const content = out.flatMap((g) => g.items).find((i) => i.href === "/dashboard/content");
    expect(content).toBe(pillars[0].items.find((i) => i.href === "/dashboard/content"));
  });

  it("★★drops a heading with nothing under it rather than showing an empty section", () => {
    // ★A BUILD MUST NOT FAIL BECAUSE A PILLAR WAS RETIRED — and a "Found"
    // heading over empty space tells a merchant a section exists that does not.
    // The grouping names hrefs; a retired or mistyped one simply leaves its
    // question with nothing to answer it, and the question goes with it.
    const withoutPresence: NavGroupLike<Item>[] = [
      { label: "", items: pillars[0].items.filter((i) => i.href !== "/dashboard/presence") },
    ];
    const out = funnelNav(withoutPresence, home);
    expect(out.map((g) => g.label)).not.toContain("Found");
    expect(hrefs(out)).toHaveLength(hrefs(withoutPresence).length + 1);
  });

  it("★★keeps the REAL pillar when the home href is also a top-level item", () => {
    // ★★THE CALLER'S ARGUMENT IS A STUB — an href, a label and an icon — while
    // a real pillar carries an entitlement key, upsell copy and subitems.
    // Preferring the stub deleted all of it SILENTLY: an unentitled org would
    // stop seeing the locked upsell and simply see a working link. The
    // occurrence count is 1 either way, so "exactly once" cannot catch it.
    type Gated = Item & { feature?: string; subItems?: { href: string }[] };
    const real: Gated = {
      href: "/dashboard/pulse",
      label: "Pulse",
      feature: "growth.nav",
      subItems: [{ href: "/dashboard/pulse/value" }],
    };
    const withReal: NavGroupLike<Gated>[] = [{ label: "", items: [...pillars[0].items, real] }];
    const out = funnelNav(withReal, home as Gated);
    const emitted = out.flatMap((g) => g.items).find((i) => i.href === "/dashboard/pulse");
    expect(emitted).toBe(real);
    expect(emitted?.feature).toBe("growth.nav");
  });

  it("★★never lists the promoted home twice, even once it is a pillar of its own", () => {
    // ★TODAY Outcomes is promoted from a SUBITEM, so it is not in the pillar
    // list and the exclusion costs nothing. The moment it becomes a top-level
    // pillar it would appear in the lead AND in the tail — the "exactly once"
    // rule breaking silently on the one item the navigation is built around.
    const withHome: NavGroupLike<Item>[] = [
      { label: "", items: [...pillars[0].items, home] },
    ];
    const out = hrefs(funnelNav(withHome, home));
    expect(out.filter((h) => h === "/dashboard/pulse")).toHaveLength(1);
  });

  it("★removes the promoted route from whichever parent held it as a subitem", () => {
    // Outcomes lives under Growth in the pillar navigation. Promoted without
    // this, the route is in two places at once: both entries light up on it,
    // Growth auto-expands beneath its own promoted child, and in the collapsed
    // rail the two are indistinguishable.
    type WithSubs = Item & { subItems?: { href: string }[] };
    const withSubs: NavGroupLike<WithSubs>[] = [
      {
        label: "",
        items: [
          {
            href: "/dashboard/growth",
            label: "Growth",
            subItems: [{ href: "/dashboard/growth" }, { href: "/dashboard/pulse" }],
          },
        ],
      },
    ];
    const out = funnelNav(withSubs, home as WithSubs);
    const growth = out.flatMap((g) => g.items).find((i) => i.href === "/dashboard/growth");
    expect(growth?.subItems?.map((s) => s.href)).toEqual(["/dashboard/growth"]);
    // ★AND THE ORIGINAL IS NOT MUTATED. The pillar navigation is a module-scope
    // constant shared with the un-flagged render; editing it in place would
    // change what a merchant WITHOUT the flag sees.
    expect(withSubs[0].items[0].subItems?.map((s) => s.href)).toEqual([
      "/dashboard/growth",
      "/dashboard/pulse",
    ]);
  });
});

describe("the flag itself", () => {
  it("★the flag is OFF for every spelling of off", async () => {
    // ★★COMPARED AGAINST "1", NOT COERCED. `process.env` values are strings, so
    // `Boolean(process.env.X)` is true for "0" and "false" — the two spellings
    // somebody switching a flag OFF is most likely to reach for. The failure is
    // a navigation reorganisation shipping to every merchant because a variable
    // said "false".
    // ★"1" IS IN THIS LIST DELIBERATELY. The flag was declared here taking "1"
    // before it moved to lib/flags.ts and adopted the repo's "true" convention;
    // the old spelling must now read as OFF rather than half-working.
    for (const value of ["0", "false", "no", "off", "1", ""]) {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_OUTCOMES_HOME", value);
      const mod = await import("./nav-home");
      expect(mod.OUTCOMES_HOME, `NEXT_PUBLIC_OUTCOMES_HOME=${JSON.stringify(value)}`).toBe(false);
    }
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("★the home route is Overview whatever the flag says (the flag no longer moves it)", async () => {
    // The redirect and the sidebar's logo both read this. Two copies is how a
    // click on the mark comes to land somewhere other than where the app opened.
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OUTCOMES_HOME", "true");
    const on = await import("./nav-home");
    expect(on.HOME_ROUTE).toBe("/dashboard/overview");

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OUTCOMES_HOME", "");
    const off = await import("./nav-home");
    expect(off.HOME_ROUTE).toBe("/dashboard/overview");

    vi.unstubAllEnvs();
    vi.resetModules();
  });
});

describe("landingRoute", () => {
  it("★★rewrites the server's HOME literal, because the api cannot know the flag", async () => {
    // `NEXT_PUBLIC_OUTCOMES_HOME` is build-inlined into the browser bundle;
    // verify-magic and the WordPress bridge both hand back /dashboard/overview
    // as "the app's home" from a separate deployment. With the flag on, signing
    // in — the PRIMARY entry into the product — landed on the one screen the
    // flag demotes.
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OUTCOMES_HOME", "true");
    const on = await import("./nav-home");
    expect(on.landingRoute("/dashboard/overview")).toBe("/dashboard/overview");

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OUTCOMES_HOME", "");
    const off = await import("./nav-home");
    expect(off.landingRoute("/dashboard/overview")).toBe("/dashboard/overview");

    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("★leaves a route the server MEANT exactly as it is", async () => {
    // A Shopify claim page, an invite, a deep link — the server chose those,
    // and this must not second-guess a destination that is not "home".
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OUTCOMES_HOME", "true");
    const on = await import("./nav-home");
    for (const route of [
      "/dashboard/commerce/channels",
      "/dashboard/overview/setup",
      "/onboarding/launch",
    ]) {
      expect(on.landingRoute(route)).toBe(route);
    }
    vi.unstubAllEnvs();
    vi.resetModules();
  });
});
