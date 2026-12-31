import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "@/components/peaks/static-markup-without-icons";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { MemoryView } = await import("./memory-view");
const { STUDIO_COPY } = await import("@/lib/studio-copy");

import type { MemoryLine, MemoryRead, MemoryTrends } from "@/lib/api/creative";

const line = (over: Partial<MemoryLine> = {}): MemoryLine => ({
  id: "l1",
  text: "You prefer deep reds and gold borders",
  kind: "taste",
  source: "learned",
  origin: "A pattern we noticed",
  evidence: { count: 12, since: "2026-11-03T00:00:00.000Z", basis: "pattern", label: "Based on 12 posts, since 3 Nov." },
  editable: false,
  ...over,
});
const mine = (over: Partial<MemoryLine> = {}) => line({ id: "mine", text: "Keep headlines short", source: "you", editable: true, evidence: null, origin: "You wrote this", ...over });
const data = (over: Partial<MemoryRead> = {}): MemoryRead => ({
  lines: [line()],
  rules: [
    { text: "Your logo and legal text stay as they are.", changeIn: "brand-kit" },
    { text: "Health claims follow IN rules.", changeIn: null },
  ],
  note: "Learning never overrides these.",
  totalLines: 1,
  trends: { approvedPosts: 3, enough: false, needs: 10, comparable: false, firstMonth: null, now: null, lines: [] },
  pooledOptIn: false,
  learnFromHearts: true,
  finalsAsExamples: true,
  ...over,
});
const trends = (over: Partial<MemoryTrends> = {}): MemoryTrends => ({
  approvedPosts: 14,
  enough: true,
  needs: 10,
  comparable: true,
  firstMonth: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z", posts: 4 },
  now: { from: "2026-12-01T00:00:00.000Z", to: "2026-12-20T00:00:00.000Z", posts: 10 },
  lines: [
    { key: "liked_first_try", now: 38, first: 21, unit: "percent", direction: "better", evidence: { now: 10, first: 4 } },
    { key: "changes_per_post", now: 1.2, first: 2.5, unit: "count", direction: "better", evidence: { now: 10, first: 4 } },
    { key: "peaks_per_post", now: 640, first: 780, unit: "peaks", direction: "better", evidence: { now: 10, first: 4 } },
  ],
  ...over,
});
const actions = { onStop: () => {}, onSave: async () => true, onAdd: async () => true, onPooled: () => {}, onPrivacy: () => {}, onExport: () => {}, onWipe: () => {} };
const render = (over: Partial<Parameters<typeof MemoryView>[0]> = {}) =>
  renderToStaticMarkup(<MemoryView status="ready" data={data()} proTools={false} canChange onRetry={() => {}} actions={actions} {...over} />);

describe("the trends' own read", () => {
  const read = (over: Partial<NonNullable<Parameters<typeof MemoryView>[0]["trendsRead"]>>) => render({ trendsRead: { error: false, stale: false, onRetry: () => {}, ...over } });
  it("★a refused window is an error inside the trends section only: the taste lines and the rules are still drawn", () => {
    const html = read({ error: true });
    expect(html).toContain("We couldn&#x27;t read how it is doing for these dates.");
    expect(html).toContain("You prefer deep reds and gold borders");
    expect(html).toContain("Your logo and legal text stay as they are.");
  });
  it("while the trends load there is a skeleton for them and the rest is drawn", () => {
    const html = read({});
    expect(html).toContain('aria-label="Is it getting better?"');
    expect(html).toContain("You prefer deep reds and gold borders");
  });
  it("the last window's tiles stay, dimmed and busy, while the next one loads", () => {
    const html = read({ trends: trends(), stale: true });
    expect(html).toContain("opacity-60");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Liked on the first try");
  });
  it("a loaded window is drawn plain", () => {
    expect(read({ trends: trends() })).not.toContain("opacity-60");
  });
});

describe("memory page states", () => {
  it("loading: skeletons only", () => {
    const html = render({ status: "loading", data: undefined });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("Your taste");
  });
  it("error: an error with Retry, never the empty state", () => {
    const html = render({ status: "error", data: undefined });
    expect(html).toContain("Couldn&#x27;t load what we&#x27;ve learned about you");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Nothing learned yet");
  });
  it("ready with no data is also an error, never a blank page", () => expect(render({ data: undefined })).toContain("Try again"));
  it("offline: says so", () => expect(render({ status: "offline", data: undefined })).toContain("offline"));
  it("empty: the spec's words, with See ideas; the rules and privacy still show", () => {
    const html = render({ data: data({ lines: [] }) });
    expect(html).toContain("Nothing learned yet");
    expect(html).toContain("After you shortlist or skip a few previews, we&#x27;ll note what you like here. You can change or delete anything.");
    expect(html).toContain('href="/dashboard/studio"');
    expect(html).toContain("Rules that always win");
    expect(html).toContain("Privacy");
  });
});

describe("learned lines", () => {
  it("each line shows its sentence, its evidence and a labelled Stop using this", () => {
    const html = render();
    expect(html).toContain("You prefer deep reds and gold borders");
    expect(html).toContain("A pattern we noticed. Based on 12 posts, since 3 Nov.");
    expect(html).toContain('aria-label="Stop using: You prefer deep reds and gold borders"');
    expect(html).toContain("Stop using this");
  });
  it("a thin line says it is an early guess", () => {
    const html = render({ data: data({ lines: [line({ evidence: { count: 2, since: "2026-11-03T00:00:00.000Z", basis: "pattern", label: "Early guess. Based on 2 posts." } })] }) });
    expect(html).toContain("Early guess. Based on 2 posts.");
  });
  it("a line from a test says so and nothing claims proof", () => {
    const html = render({ data: data({ lines: [line({ origin: "From a test of two versions" })] }) });
    expect(html).toContain("From a test of two versions");
    expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/bproofb|bprovedb|because of this/i);
  });
  it("lines are list items", () => expect(render()).toMatch(/<ul[^>]*>\s*<li/));
  it("novices cannot edit or add: no Edit button, no Add a preference", () => {
    const html = render({ proTools: false, data: data({ lines: [mine({ editable: false })] }) });
    expect(html).not.toContain(">Edit<");
    expect(html).not.toContain("Add a preference");
  });
  it("Pro tools: a line the merchant wrote can be edited; a learned one cannot be reworded", () => {
    const html = render({ proTools: true, data: data({ lines: [mine(), line()] }) });
    expect(html).toContain('aria-label="Edit: Keep headlines short"');
    expect(html).not.toContain('aria-label="Edit: You prefer deep reds');
    expect(html).toContain("Add a preference");
    expect(html).toContain("0 of 140 characters");
    expect(html).toContain("You wrote this");
  });
  it("the editor opens with a labelled field and a character count", () => {
    const html = render({ proTools: true, initialEditingId: "mine", data: data({ lines: [mine()] }) });
    expect(html).toContain('for="studio-line-mine"');
    expect(html).toContain('value="Keep headlines short"');
    expect(html).toContain("20 of 140 characters");
    expect(html).toContain("Save");
    expect(html).toContain("Cancel");
  });
  it("the delete button is off while that line's delete is in flight", () => {
    const html = render({ busyIds: new Set(["l1"]) });
    const button = html.slice(html.lastIndexOf("<button", html.indexOf("Stop using this")), html.indexOf("Stop using this"));
    expect(button).toContain('disabled=""');
  });
  it("with Pro tools off, a line the merchant wrote can be stopped but not edited", () => {
    const html = render({ proTools: false, data: data({ lines: [mine()] }) });
    expect(html).not.toContain(">Edit<");
    expect(html).toContain("Stop using this");
  });
  it("a viewer reads everything and changes nothing, and is told why", () => {
    const html = render({ canChange: false, proTools: true });
    expect(html).not.toContain("Stop using this");
    expect(html).not.toContain("Add a preference");
    expect(html).toContain("Ask an editor to change this.");
    expect(html).toContain("You prefer deep reds and gold borders");
  });
});

describe("rules that always win", () => {
  it("are shown apart, with no edit or stop control, and a link to the Brand Kit", () => {
    const html = render({ proTools: true });
    const rules = html.slice(html.indexOf("Rules that always win"), html.indexOf("Privacy"));
    expect(rules).toContain("Your logo and legal text stay as they are.");
    expect(rules).toContain("Health claims follow IN rules.");
    expect(rules).toContain("Learning never overrides these.");
    expect(rules).toContain('href="/dashboard/drive?tab=brand"');
    expect(rules).not.toContain("Stop using");
    expect(rules).not.toContain(">Edit<");
    expect(rules.match(/Edit in Brand Kit/g)).toHaveLength(1);
  });
  it("two rules with the same words both draw", () => {
    const rule = { text: "Same words.", changeIn: null } as const;
    expect(render({ data: data({ rules: [rule, rule] }) }).match(/Same words\./g)).toHaveLength(2);
  });
  it("a rule line that slips into the taste list is not shown as a learned line", () => {
    const html = render({ data: data({ lines: [line({ id: "r", kind: "rule", text: "Never show prices" })] }) });
    expect(html).not.toContain("Never show prices");
    expect(html).toContain("Nothing learned yet");
  });
});

describe("trend and privacy", () => {
  it("under ten approved posts says how many are needed, with no trend", () => {
    const html = render();
    expect(html).toContain("Needs about 10 posts to show a trend.");
    expect(html).toContain("3 approved posts so far.");
  });
  it("with enough posts it says what it is based on", () => expect(render({ data: data({ trends: trends() }) })).toContain("Based on 14 approved posts."));
  it("shows the three lines, each now against the first month, with the posts behind it", () => {
    const html = render({ data: data({ trends: trends() }) });
    for (const t of ["Liked on the first try", "Changes per approved post", "Peaks per approved post"]) expect(html).toContain(t);
    expect(html).toContain("38%");
    expect(html).toContain("1.2");
    expect(html).toContain("640 Peaks");
    expect(html).toContain("Based on 10 recent posts and 4 from your first month.");
    expect(html).toContain("Liked on the first try: 38% now, 21% in your first month");
    expect(html).toContain("Peaks per approved post: 640 Peaks now, 780 Peaks in your first month");
    expect(html).toContain("Better than your first month");
    expect(html).toContain('data-direction="better"');
    expect(html).not.toContain("Needs about 10 posts");
  });
  describe("a window against the one before it (GROWTHW)", () => {
    const windowTrends = (over: Partial<MemoryTrends> = {}) =>
      trends({
        basis: "window",
        firstMonth: null,
        prior: { from: "2026-10-26T00:00:00.000Z", to: "2026-11-23T00:00:00.000Z", posts: 9 },
        lines: [
          { key: "liked_first_try", now: 58, first: 44, unit: "percent", direction: "better", evidence: { now: 10, first: 9 } },
          { key: "changes_per_post", now: 1.4, first: 2.1, unit: "count", direction: "better", evidence: { now: 10, first: 9 } },
          { key: "peaks_per_post", now: 412, first: 558, unit: "peaks", direction: "better", evidence: { now: 10, first: 9 } },
        ],
        ...over,
      });
    const win = { days: 28, from: "2026-11-23", to: "2026-12-20", custom: false };
    it("★says the window, reads each tile as a change from the window before it, and rounds Peaks to the nearest 5", () => {
      const html = render({ data: data({ trends: windowTrends() }), trendWindow: win });
      expect(html).toContain("last 28 days vs the 28 before");
      expect(html).not.toContain("your first month");
      expect(html).toContain("14 more in every 100");
      expect(html).toContain("from 2.1, fewer is better");
      expect(html).toContain("from 560, fewer is better");
      expect(html).toContain("410 Peaks");
      expect(html).toContain("10 posts in this window, 9 in the one before");
      expect(html).toContain("Peaks per approved post: 410 Peaks in this window, 560 Peaks in the window before");
    });
    it("a fall that is better keeps the down arrow and the good tone; a rise in a share shows the up arrow", () => {
      const html = render({ data: data({ trends: windowTrends() }), trendWindow: win });
      const changes = html.slice(html.indexOf('data-trend="changes_per_post"'), html.indexOf('data-trend="peaks_per_post"'));
      expect(changes).toContain("▼");
      expect(changes).toContain('data-tone="good"');
      const liked = html.slice(html.indexOf('data-trend="liked_first_try"'), html.indexOf('data-trend="changes_per_post"'));
      expect(liked).toContain("▲");
    });
    it("worse is worse, and an unchanged number says no change", () => {
      const html = render({
        data: data({ trends: windowTrends({ lines: [{ key: "liked_first_try", now: 10, first: 30, unit: "percent", direction: "worse", evidence: { now: 5, first: 5 } }, { key: "peaks_per_post", now: 100, first: 100, unit: "peaks", direction: "same", evidence: { now: 5, first: 5 } }] }) }),
        trendWindow: win,
      });
      expect(html).toContain("20 fewer in every 100");
      expect(html).toContain('data-tone="bad"');
      expect(html).toContain("no change");
    });
    it("★Peaks are compared after rounding to the nearest 5: 101 against 102 is flat with no tone, and a real move reads 'from 1,205' with an arrow", () => {
      const peaks = (now: number, first: number) => render({ data: data({ trends: windowTrends({ lines: [{ key: "peaks_per_post", now, first, unit: "peaks", direction: "worse", evidence: { now: 5, first: 5 } }] }) }), trendWindow: win });
      const flat = peaks(101, 102);
      expect(flat).toContain("no change");
      expect(flat).not.toContain("▲");
      expect(flat).not.toContain("▼");
      expect(flat).not.toContain('data-tone="bad"');
      expect(flat).not.toContain('data-tone="good"');
      const flatBig = peaks(1201, 1202);
      expect(flatBig).toContain("no change");
      const moved = peaks(1400, 1203);
      expect(moved).toContain("▲");
      expect(moved).toContain("from 1,205");
    });
    it("a custom window says its own length; a window too thin to compare says so in its words", () => {
      const html = render({ data: data({ trends: windowTrends({ comparable: false, lines: [] }) }), trendWindow: { ...win, days: 9, custom: true } });
      expect(html).toContain("these 9 days vs the 9 before");
      expect(html).toContain("Still comparing with the 9 days before.");
      expect(html).not.toContain("your first month");
    });
    it("an older api that answers the first month keeps its words even when a window was picked", () => {
      expect(render({ data: data({ trends: trends() }), trendWindow: win })).toContain("now against your first month");
    });
  });
  it("says worse and same as they are, never as proof", () => {
    const html = render({ data: data({ trends: trends({ lines: [{ key: "liked_first_try", now: 10, first: 30, unit: "percent", direction: "worse", evidence: { now: 5, first: 5 } }, { key: "peaks_per_post", now: 5, first: 5, unit: "peaks", direction: "same", evidence: { now: 5, first: 5 } }] }) }) });
    expect(html).toContain("Not better than your first month yet");
    expect(html).toContain("The same as your first month");
    expect(html).not.toMatch(/proved|because of/i);
  });
  it("past ten posts but with a stretch too thin to compare it says it is still comparing, and draws no card", () => {
    const html = render({ data: data({ trends: trends({ comparable: false, lines: [] }) }) });
    expect(html).toContain("Based on 14 approved posts.");
    expect(html).toContain("Still comparing with your first month.");
    expect(html).not.toContain("Liked on the first try");
  });
  it("under ten posts keeps the one plain line (no cards, no comparison)", () => {
    const html = render({ data: data({ trends: trends({ approvedPosts: 9, enough: false, comparable: false, lines: [], firstMonth: null, now: null }) }) });
    expect(html).toContain("Needs about 10 posts to show a trend.");
    expect(html).not.toContain("Liked on the first try");
  });
  it("the opt-in switch is a labelled switch, off by default, with its help", () => {
    const html = render();
    expect(html).toContain('for="studio-pooled"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Patterns only, never your pictures or text.");
  });
  it("the switch waits while a change is on its way", () => {
    expect(render({ pooledBusy: true })).toMatch(/role="switch"[^>]*disabled=""/);
  });
  it("the two privacy switches are labelled, on by default, and the old not-available note is gone", () => {
    const html = render();
    expect(html).toContain('for="studio-learn-hearts"');
    expect(html).toContain("Learn from my hearts and edits");
    expect(html).toContain('for="studio-finals-examples"');
    expect(html).toContain("Use my finals as examples");
    expect(html).not.toContain("Not available yet");
    expect(html.match(/aria-checked="true"/g)).toHaveLength(2);
  });
  it("each switch shows what the api says, and waits while a change is on its way", () => {
    const off = render({ data: data({ learnFromHearts: false }) });
    expect(off.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(off.match(/aria-checked="false"/g)).toHaveLength(2); // the opt-in is off too
    const busy = render({ privacyBusy: true });
    expect(busy.match(/id="studio-(learn-hearts|finals-examples)"[^>]*disabled=""/g) ?? busy.match(/role="switch"[^>]*disabled=""/g)).not.toBeNull();
    const viewer = render({ canChange: false });
    expect((viewer.match(/disabled=""/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
  it("on shows checked", () => expect(render({ data: data({ pooledOptIn: true }) })).toContain('aria-checked="true"'));
  it("Export and Wipe are there; a viewer cannot wipe or change the switch", () => {
    const html = render();
    expect(html).toContain("Export");
    expect(html).toContain("Forget everything Studio learned");
    const viewer = render({ canChange: false });
    const wipe = viewer.slice(viewer.lastIndexOf("<button", viewer.indexOf("Forget everything Studio learned")), viewer.indexOf("Forget everything Studio learned"));
    expect(wipe).toContain('disabled=""');
  });
  it("the wipe confirmation says it cannot be undone and the Library is untouched", () => {
    expect(STUDIO_COPY.learned.wipeBody).toBe("This can't be undone. Your files in Drive stay.");
  });
});

describe("paging the taste lines", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => line({ id: `l${i}`, text: `Line ${i}` }));
  it("with more waiting it says how many are shown and offers Show more", () => {
    const html = render({ data: data({ lines: many(50), totalLines: 230 }), hasMore: true });
    expect(html).toContain("Showing 50 of 230");
    expect(html).toContain("Show more");
  });
  it("while the next page loads the button is off and says so", () => {
    const html = render({ data: data({ lines: many(50), totalLines: 230 }), hasMore: true, loadingMore: true });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Loading more/);
  });
  it("on the last page there is no button, and the count still says it is all of them", () => {
    const html = render({ data: data({ lines: many(3), totalLines: 3 }), hasMore: false });
    expect(html).not.toContain("Show more");
    expect(html).not.toContain("Showing");
  });
  it("a first page with no taste line on it but more behind it is not 'nothing learned yet'", () => {
    const html = render({ data: data({ lines: [], totalLines: 4 }), hasMore: true });
    expect(html).not.toContain("Nothing learned yet");
    expect(html).toContain("Show more");
  });
  it("a short page that has more behind it does not claim to be everything", () => {
    const html = render({ data: data({ lines: many(5), totalLines: 8 }), hasMore: false });
    expect(html).toContain("Showing 5 of 8");
  });
});
