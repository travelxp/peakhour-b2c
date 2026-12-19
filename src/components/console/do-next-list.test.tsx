import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
const { DoNextList, failedBanner } = await import("./do-next-list");

const NOW = new Date("2026-12-17T10:00:00Z");
const j = (n: number, o: Record<string, unknown> = {}) => ({ key: `c:t:${n}`, cls: "c" as const, level: 1 as const, pillar: "inbox" as const, icon: "chat", title: `Job ${n}`, since: "2026-12-17T06:00:00Z", due: null, href: "/dashboard/inbox", verb: "Reply", ...o });
const html = (p: Partial<React.ComponentProps<typeof DoNextList>>) => renderToStaticMarkup(<DoNextList title="Do next" jobs={[]} status="ok" onAction={() => {}} onRetry={() => {}} now={NOW} {...p} />);

describe("DoNextList", () => {
  it("shows five rows then Show N more, each with a named button and menu", () => {
    const out = html({ jobs: [1, 2, 3, 4, 5, 6, 7].map((n) => j(n)) });
    expect(out.match(/data-job=/g)).toHaveLength(5);
    expect(out).toContain("Show 2 more");
    expect(out).toContain('aria-label="Reply: Job 1"');
    expect(out).toContain('aria-label="More: Job 1"');
    expect(out).toContain("Waiting 4 hours");
  });
  it("says nothing is waiting only when every source was read", () => {
    expect(html({})).toContain("Nothing is waiting on you.");
    const failed = html({ failed: ["inbox"] });
    expect(failed).not.toContain("Nothing is waiting on you.");
    expect(failed).toContain("Inbox didn&#x27;t load");
    expect(failed).toContain("Try again");
  });
  it("shows a read that failed as an error, never as an empty list", () => {
    const out = html({ status: "error" });
    expect(out).not.toContain("Nothing is waiting on you.");
    expect(out).toContain("Try again");
  });
  it("keeps the rest of the list when one source failed", () => {
    const out = html({ jobs: [j(1)], failed: ["comments"] });
    expect(out).toContain("Job 1");
    expect(failedBanner(["comments", "reviews"])).toBe("Comments and Google reviews didn't load, so some jobs may be missing.");
  });
});

describe("DoNextList on Presence", () => {
  const p = (o: Record<string, unknown> = {}) => j(1, { key: "a:presence:review:r1", cls: "a" as const, pillar: "presence" as const, title: "A 1-star review", ...o });
  it("shows the level and the shop's name when asked", () => {
    const out = html({ jobs: [p({ workLevel: "urgent", place: "Kochi" })], showLevels: true, footnote: "Later hides a row for 7 days. Ignore stops it for good." });
    expect(out).toContain("Urgent");
    expect(out).toContain("Kochi");
    expect(out).toContain("Later hides a row for 7 days.");
  });
  it("shows neither without the switch", () => {
    const out = html({ jobs: [p({ workLevel: "urgent", place: "Kochi" })] });
    expect(out).not.toContain("Urgent");
    expect(out).not.toContain("Kochi");
  });
});

describe("DoNextList: a listing-score read that failed", () => {
  it("is named in words, not by its id", () => expect(failedBanner(["gaps"])).toBe("Listing score tips didn't load, so some jobs may be missing."));
});
