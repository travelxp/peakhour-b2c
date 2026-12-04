import { describe, expect, it } from "vitest";
import { buildNeedsYou, NEEDS_YOU_PILLARS } from "./use-needs-you";
import type { HomeSummary } from "./use-home-summary";
import type { AttentionResponse } from "./use-attention";
import type { NeedsOk } from "./use-needs-ok";

const summary = (needsYou: HomeSummary["needsYou"]) => ({ needsYou, activity: { windowHours: 24, pillars: [], since: "" } }) as unknown as HomeSummary;
const attention = (alerts: AttentionResponse["alerts"]): AttentionResponse => ({ alerts, totalCount: alerts.length });
const alert = (kind: AttentionResponse["alerts"][number]["kind"], extra = {}) => ({ id: kind, kind, severity: "red" as const, title: "T", description: "D", actionUrl: "/x", actionLabel: "Fix it", ...extra });

describe("buildNeedsYou", () => {
  it("is loading until both sources answer", () => {
    expect(buildNeedsYou({}).status).toBe("loading");
    expect(buildNeedsYou({ summary: summary([]) }).status).toBe("loading");
  });
  it("zero is 0, not null, when everything was read", () => {
    const r = buildNeedsYou({ summary: summary([]), attention: attention([]) });
    expect(r.total).toBe(0);
    expect(r.status).toBe("ok");
    expect(Object.keys(r.byPillar).sort()).toEqual([...NEEDS_YOU_PILLARS].sort());
  });
  it("an unreadable source makes total null and status error, never 0", () => {
    const r = buildNeedsYou({ summary: summary([]), attentionError: true });
    expect(r.total).toBeNull();
    expect(r.status).toBe("error");
    expect(r.alsoWaiting.comments).toBeNull();
    expect(buildNeedsYou({ summaryError: true, attention: attention([]) }).total).toBeNull();
  });
  it("maps the summary rail by pillar, support to inbox, and total is the sum of slices", () => {
    const r = buildNeedsYou({
      summary: summary([
        { type: "approve", channel: "linkedin", refId: "1", title: "A", ctaHref: "/a", pillar: "content" },
        { type: "reconnect", channel: "facebook", refId: "2", title: "B", ctaHref: "/b", pillar: "support" },
        { type: "failed", channel: "x", refId: "3", title: "C", ctaHref: "/c", pillar: "growth" },
      ]),
      attention: attention([alert("presence_listing"), alert("webhook_health")]),
    });
    expect(r.byPillar.content).toHaveLength(1);
    expect(r.byPillar.inbox[0].verb).toBe("Reconnect");
    expect(r.byPillar.growth[0].kind).toBe("fix");
    expect(r.byPillar.presence).toHaveLength(1);
    expect(r.byPillar.account).toHaveLength(1);
    expect(r.total).toBe(5);
    expect(r.total).toBe(NEEDS_YOU_PILLARS.reduce((n, p) => n + r.byPillar[p].length, 0));
  });
  it("X mentions are a queue: counted in alsoWaiting.comments, not in total", () => {
    const r = buildNeedsYou({ summary: summary([]), attention: attention([alert("x_mentions_unread", { count: 4 })]) });
    expect(r.total).toBe(0);
    expect(r.alsoWaiting.comments).toBe(4);
    expect(r.alsoWaiting.inbox).toBeNull();
  });
  it("needs-ok replaces the summary's content approvals, routes studio and web pages, skips suggestions", () => {
    const needsOk = {
      total: 3,
      workTotal: 3,
      sources: [
        { source: "scheduled_posts", label: "", holdsWork: true, count: 1, failed: false, items: [{ source: "scheduled_posts", id: "p", title: "Post", holdsWork: true, why: "w", createdAt: null, href: "/p", channel: "x" }] },
        { source: "studio_shortlist", label: "", holdsWork: true, count: 1, failed: false, items: [{ source: "studio_shortlist", id: "s", title: "Pic", holdsWork: true, why: "", createdAt: null, href: "/s", channel: "" }] },
        { source: "ideas", label: "", holdsWork: false, count: 1, failed: false, items: [{ source: "ideas", id: "i", title: "Idea", holdsWork: false, why: "", createdAt: null, href: "/i", channel: "" }] },
      ],
    } as unknown as NeedsOk;
    const r = buildNeedsYou({
      summary: summary([{ type: "approve", channel: "x", refId: "1", title: "dup", ctaHref: "/a", pillar: "content" }]),
      attention: attention([]),
      needsOk,
    });
    expect(r.byPillar.content.map((i) => i.title)).toEqual(["Post"]);
    expect(r.byPillar.studio).toHaveLength(1);
    expect(r.total).toBe(2);
  });
  it("keeps the summary's content approvals when needs-ok failed", () => {
    const r = buildNeedsYou({ summary: summary([{ type: "approve", channel: "x", refId: "1", title: "kept", ctaHref: "/a", pillar: "content" }]), attention: attention([]), needsOkError: true });
    expect(r.byPillar.content).toHaveLength(1);
    expect(r.status).toBe("ok");
  });
});
