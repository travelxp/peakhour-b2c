import { describe, expect, it } from "vitest";
import { emptyByPillar, mapNeedsYou, NEEDS_YOU_PILLARS, waitingFor } from "./use-needs-you";
import type { NeedsYouWire } from "@/lib/api/console-home";

const NOW = new Date("2026-12-05T12:00:00Z");
const item = (over: Record<string, unknown> = {}) => ({ id: "a", pillar: "content", kind: "decision", title: "T", href: "/h", verb: "Review", since: null, ...over });
const wire = (over: Partial<NeedsYouWire> = {}): NeedsYouWire => ({
  total: 0,
  byPillar: {},
  alsoWaiting: { inbox: 0, leads: 0, comments: 0, googleReviews: 0 },
  alsoWaitingReasons: {},
  alsoWaitingAtLeast: {},
  sources: { summary: true, attention: true, needsOk: true },
  generatedAt: NOW.toISOString(),
  ...over,
}) as NeedsYouWire;

describe("mapNeedsYou", () => {
  it("carries the Needs your OK page's count, and null when the api did not send it", () => {
    const wire = { total: 1, byPillar: {}, alsoWaiting: { inbox: 0, leads: 0, comments: 0, googleReviews: 0 }, alsoWaitingReasons: {}, alsoWaitingAtLeast: {}, sources: { summary: true, attention: true, needsOk: true }, generatedAt: "x" } as never;
    expect(mapNeedsYou({ ...(wire as object), needsOkCount: 5 } as never, false, NOW).needsOkCount).toBe(5);
    expect(mapNeedsYou(wire, false, NOW).needsOkCount).toBeUndefined();
  });

  it("is loading until the api answers", () => {
    const r = mapNeedsYou(undefined, false, NOW);
    expect(r.status).toBe("loading");
    expect(r.total).toBeNull();
  });

  it("zero is 0, not null, when the api read everything", () => {
    const r = mapNeedsYou(wire(), false, NOW);
    expect(r.total).toBe(0);
    expect(r.status).toBe("ok");
    expect(Object.keys(r.byPillar).sort()).toEqual([...NEEDS_YOU_PILLARS].sort());
  });

  it("a failed read, or a partial answer (total null), is an error and never 0", () => {
    expect(mapNeedsYou(undefined, true, NOW)).toMatchObject({ total: null, status: "error" });
    expect(mapNeedsYou(wire({ total: null }), false, NOW)).toMatchObject({ total: null, status: "error" });
    // a failed refetch that kept the last good answer is still an error
    expect(mapNeedsYou(wire({ total: 5 }), true, NOW)).toMatchObject({ total: null, status: "error" });
  });

  it("maps each pillar, keeps the api's verb and link, and fills pillars the api left out", () => {
    const r = mapNeedsYou(wire({ total: 2, byPillar: { content: [item({ id: "c" }) as never], inbox: [item({ id: "i", pillar: "inbox", verb: "Reconnect", href: "/dashboard/inbox" }) as never] } }), false, NOW);
    expect(r.byPillar.content[0]).toMatchObject({ id: "c", verb: "Review", href: "/h" });
    expect(r.byPillar.inbox[0]).toMatchObject({ verb: "Reconnect", href: "/dashboard/inbox" });
    expect(r.byPillar.growth).toEqual([]);
    expect(r.total).toBe(2);
  });

  it("folds the age into the meta line, after what the source said", () => {
    const r = mapNeedsYou(wire({ total: 2, byPillar: { content: [item({ since: "2026-12-02T12:00:00Z", meta: "linkedin" }) as never, item({ id: "b", since: null }) as never] } }), false, NOW);
    expect(r.byPillar.content[0]).toMatchObject({ meta: "linkedin · waiting 3 days", since: "2026-12-02T12:00:00Z" });
    expect(r.byPillar.content[1]!.meta).toBeUndefined();
  });

  it("passes the three queue counts through, null staying null with its reason", () => {
    const r = mapNeedsYou(wire({ alsoWaiting: { inbox: 4, leads: null, comments: 0, googleReviews: 7 }, alsoWaitingReasons: { leads: "No lead source is connected yet." }, alsoWaitingAtLeast: { googleReviews: true } }), false, NOW);
    expect(r.alsoWaiting).toEqual({ inbox: 4, leads: null, comments: 0, googleReviews: 7 });
    expect(r.alsoWaitingReasons.leads).toMatch(/lead source/);
    expect(r.alsoWaitingAtLeast).toEqual({ googleReviews: true });
  });
  it("carries the queues this person does not look after, and none when the api sent none", () => {
    expect(mapNeedsYou(wire({ alsoWaitingHidden: ["leads", "inbox"] }), false, NOW).alsoWaitingHidden).toEqual(["leads", "inbox"]);
    expect(mapNeedsYou(wire(), false, NOW).alsoWaitingHidden).toEqual([]);
  });
});

describe("waitingFor", () => {
  it("words the age", () => {
    expect(waitingFor("2026-12-05T11:40:00Z", NOW)).toBe("waiting less than an hour");
    expect(waitingFor("2026-12-05T11:00:00Z", NOW)).toBe("waiting 1 hour");
    expect(waitingFor("2026-12-05T06:00:00Z", NOW)).toBe("waiting 6 hours");
    expect(waitingFor("2026-12-04T11:00:00Z", NOW)).toBe("waiting 1 day");
    expect(waitingFor("2026-11-25T12:00:00Z", NOW)).toBe("waiting 10 days");
  });
  it("says nothing when it cannot", () => {
    expect(waitingFor(null, NOW)).toBe("");
    expect(waitingFor("nope", NOW)).toBe("");
    expect(waitingFor("2026-12-06T12:00:00Z", NOW)).toBe("");
  });
});

describe("emptyByPillar", () => {
  it("has every pillar", () => {
    expect(Object.keys(emptyByPillar()).sort()).toEqual([...NEEDS_YOU_PILLARS].sort());
  });
});

describe("mapNeedsYou groups (NQ)", () => {
  it("carries the api's per-pillar groups as they come", () => {
    const r = mapNeedsYou(wire({ total: 4, groups: [{ pillar: "content", count: 4, titles: ["a", "b", "c"], more: 1, href: "/dashboard/content/needs-ok", verb: "Review", since: "2026-12-04T12:00:00Z" }] }), false, NOW);
    expect(r.groups).toEqual([{ pillar: "content", count: 4, titles: ["a", "b", "c"], more: 1, href: "/dashboard/content/needs-ok", verb: "Review", since: "2026-12-04T12:00:00Z" }]);
  });
  it("groups are null (not empty) from an api that sent none, so Home falls back to byPillar", () => {
    expect(mapNeedsYou(wire(), false, NOW).groups).toBeNull();
    expect(mapNeedsYou(undefined, false, NOW).groups).toBeNull();
  });
  it("keeps a grouped row's count and ids for the detail page", () => {
    const r = mapNeedsYou(wire({ byPillar: { content: [item({ count: 5, ids: ["p1", "p2"] })] as never } }), false, NOW);
    expect(r.byPillar.content[0]).toMatchObject({ count: 5, ids: ["p1", "p2"] });
  });
});
