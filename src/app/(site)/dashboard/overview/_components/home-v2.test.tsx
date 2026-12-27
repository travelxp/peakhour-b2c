import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/overview", useRouter: () => ({ replace: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams("") }));

const { SetupCard } = await import("./setup-card");
const { Performance } = await import("./performance");
const { Recommends } = await import("./recommends");
const { DidCard } = await import("./did-card");
const { AskBox } = await import("./ask-box");
const { checkingLine, readableUnlock, withoutIdea, unlockWithoutSetupDuplicates } = await import("@/lib/home-v2");

const steps = (keys: Array<[string, boolean | null, boolean?]>) => keys.map(([key, done, relevant = true]) => ({ key: key as "store", done, relevant }));

describe("Setup", () => {
  it("lists three steps, offers the rest, and counts done of relevant", () => {
    const html = renderToStaticMarkup(<SetupCard setup={{ steps: steps([["store", true], ["accounts", false], ["leadform", false], ["limits", false], ["team", false]]), doneCount: 1, relevantCount: 5, accountsConnected: false, generatedAt: "" }} />);
    expect(html).toContain("1 of 5 done");
    expect(html).toContain("Connect your social and ad accounts");
    expect(html).not.toContain("Connect your store");
    expect(html).toContain("Show 1 more");
  });
  it("numbers the steps still to do one after another, never skipping the one that is done", () => {
    // the second step is done: the three shown are 2, 3, 4 (one done, so the first to do is number 2), not 1, 3, 4
    const html = renderToStaticMarkup(<SetupCard setup={{ steps: steps([["store", false], ["accounts", true], ["leadform", false], ["limits", false], ["team", false]]), doneCount: 1, relevantCount: 5, accountsConnected: true, generatedAt: "" }} />);
    const nums = [...html.matchAll(/aria-hidden="true"[^>]*>(\d)<\/span>/g)].map((m) => m[1]);
    expect(nums).toEqual(["2", "3", "4"]);
  });
  it("a step whose state is not known yet (null) does not leave a gap in the numbers", () => {
    // 5 steps: store done, accounts not known, three to do: the three read 3, 4, 5 (one after another), never 2, 4, 5
    const html = renderToStaticMarkup(<SetupCard setup={{ steps: steps([["store", true], ["accounts", null], ["leadform", false], ["limits", false], ["team", false]]), doneCount: 1, relevantCount: 5, accountsConnected: false, generatedAt: "" }} />);
    const nums = [...html.matchAll(/aria-hidden="true"[^>]*>(\d)<\/span>/g)].map((m) => m[1]);
    expect(nums).toEqual(["3", "4", "5"]);
  });
  it("never shows the store step to a business without a store (4 relevant steps)", () => {
    const html = renderToStaticMarkup(<SetupCard setup={{ steps: steps([["store", false, false], ["accounts", false], ["team", false]]), doneCount: 0, relevantCount: 2, accountsConnected: false, generatedAt: "" }} />);
    expect(html).not.toContain("Connect your store");
    expect(html).toContain("0 of 2 done");
  });
});

describe("Performance", () => {
  const t = (o: object) => ({ key: "sales", label: "Sales", href: "/x", value: "₹1,71,000", ...o });
  it("shows a delta with words for a screen reader, and a trend line", () => {
    const html = renderToStaticMarkup(<Performance tiles={[t({ delta: { value: "9%", tone: "good" }, from: "from ₹1,57,000", series: [1, 2, 3] })]} days={28} compare updated="updated just now" loading={false} empty={false} />);
    expect(html).toContain("compared with the 28 days before · updated just now");
    expect(html).toContain("(better)");
    expect(html).toContain("<polyline");
    expect(html).toContain("from ₹1,57,000");
  });
  it("says why a number is missing and never shows a 0 for it", () => {
    const html = renderToStaticMarkup(<Performance tiles={[t({ label: "Site visits", value: null, na: "Connect Google Analytics" })]} days={28} compare updated={null} loading={false} empty={false} />);
    expect(html).toContain("Connect Google Analytics");
    expect(html).not.toMatch(/>0</);
  });
  it("says numbers come after you connect when there are none", () => {
    expect(renderToStaticMarkup(<Performance tiles={[]} days={28} compare updated={null} loading={false} empty />)).toContain("Your numbers show here after you connect your store or website.");
  });
});

describe("Recommends", () => {
  const idea = { key: "i:season:pongal", title: "Plan Pongal gift boxes now", evidence: "Pongal is on 15 January.", facts: ["31 orders last year"], button: { label: "Plan the posts", peaks: null, href: "/dashboard/content/plan" }, source: "season" as const };
  const props = { status: "ok" as const, onRetry: () => {}, drop: () => {}, restore: () => {}, send: async () => ({}) };
  it("shows the idea with a priced button and a Why this? that is collapsed", () => {
    const html = renderToStaticMarkup(<Recommends {...props} ideas={[{ ...idea, button: { ...idea.button, peaks: 45 } }]} />);
    expect(html).toContain("Plan Pongal gift boxes now");
    expect(html).toContain("45 Peaks");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("31 orders last year");
    expect(html).toContain('aria-label="More: Plan Pongal gift boxes now"');
  });
  it("says new ideas come later when there are none, and never an error text for an empty list", () => {
    expect(renderToStaticMarkup(<Recommends {...props} ideas={[]} />)).toContain("New ideas come as your customers and the season change.");
  });
  it("shows a failed read as an error", () => {
    expect(renderToStaticMarkup(<Recommends {...props} status="error" ideas={[]} />)).toContain("Try again");
  });
  const unlock = [
    { key: "country" as const, title: "Add your country", line: "Then Peakhour can plan for the holidays and shopping days where you sell", href: "/dashboard/settings", verb: "Add" },
    { key: "store" as const, title: "Connect your store", line: "Then ideas can use your best sellers and stock", href: "/dashboard/integrations", verb: "Connect" },
  ];
  it("with no ideas shows each unlock row with its button, and no Ignore menu", () => {
    const html = renderToStaticMarkup(<Recommends {...props} ideas={[]} unlock={unlock} />);
    expect(html).toContain("Add your country");
    expect(html).toContain("Then ideas can use your best sellers and stock");
    expect(html).toContain('href="/dashboard/settings"');
    expect(html).toContain(">Add</a>");
    expect(html).toContain('href="/dashboard/integrations"');
    expect(html).toContain(">Connect</a>");
    expect(html).not.toContain("More:");
    expect(html).not.toContain("New ideas come as your customers");
  });
  it("with no ideas says what Peakhour is checking, after the unlock rows", () => {
    const html = renderToStaticMarkup(<Recommends {...props} ideas={[]} unlock={unlock} watching={["holidays and shopping days in India", "your best sellers and stock"]} />);
    expect(html).toContain("Peakhour is checking holidays and shopping days in India and your best sellers and stock.");
    expect(html.indexOf("Connect your store")).toBeLessThan(html.indexOf("Peakhour is checking"));
  });
  it("with no unlock rows still says what it is checking", () => {
    expect(renderToStaticMarkup(<Recommends {...props} ideas={[]} watching={["questions customers ask"]} />)).toContain("Peakhour is checking questions customers ask.");
  });
  it("keeps the plain line when both are empty, and for an older api that sends neither", () => {
    expect(renderToStaticMarkup(<Recommends {...props} ideas={[]} unlock={[]} watching={[]} />)).toContain("New ideas come as your customers and the season change.");
    expect(renderToStaticMarkup(<Recommends {...props} ideas={[]} watching={undefined} unlock={undefined} />)).toContain("New ideas come as your customers and the season change.");
  });
  it("with no ideas and a failed read shows the error with Try again, not the empty lines", () => {
    const html = renderToStaticMarkup(<Recommends {...props} ideas={[]} failed={["questions"]} unlock={unlock} watching={["questions customers ask"]} />);
    expect(html).toContain("Try again");
    expect(html).not.toContain("Add your country");
    expect(html).not.toContain("Peakhour is checking");
    expect(html).not.toContain("New ideas come as your customers");
  });
  it("with ideas ignores a failed read", () => {
    const html = renderToStaticMarkup(<Recommends {...props} ideas={[idea]} failed={["questions"]} />);
    expect(html).toContain("Plan Pongal gift boxes now");
    expect(html).not.toContain("Try again");
  });
  it("shows no unlock or checking line when there are ideas", () => {
    const html = renderToStaticMarkup(<Recommends {...props} ideas={[idea]} unlock={unlock} watching={["questions customers ask"]} />);
    expect(html).toContain("Plan Pongal gift boxes now");
    expect(html).not.toContain("Add your country");
    expect(html).not.toContain("Peakhour is checking");
  });
});

describe("What Peakhour did and Ask", () => {
  it("links an item to its result and says nothing was done rather than inventing work", () => {
    const row = { id: "r", pillar: "content" as const, title: "Published 12 posts on 2 channels", count: 12, href: "/dashboard/content/results", linkLabel: "Results", outcome: "done" as const, latest: { title: "Meet our pepper growers", href: "/dashboard/content/repurposed/1", at: "" } };
    const html = renderToStaticMarkup(<DidCard rows={[row]} status="ok" onRetry={() => {}} windowWord="last 28 days" />);
    expect(html).toContain('href="/dashboard/content/repurposed/1"');
    expect(html).toContain('aria-label="Open the latest: Meet our pepper growers"');
    expect(html).toContain('href="/dashboard/content/results"');
    expect(renderToStaticMarkup(<DidCard rows={[]} status="ok" onRetry={() => {}} windowWord="last 28 days" />)).toContain("has not finished anything");
    // a source that could not be read is never "nothing happened"
    const partial = renderToStaticMarkup(<DidCard rows={[]} status="ok" onRetry={() => {}} windowWord="last 28 days" note="Some of this could not be read: posts." />);
    expect(partial).not.toContain("has not finished anything");
    expect(partial).toContain("could not read everything");
  });
  it("names the Ask box", () => {
    expect(renderToStaticMarkup(<AskBox />)).toContain('aria-label="Ask Peakhour"');
  });
});

describe("checkingLine", () => {
  it("joins one, two and three phrases in plain English", () => {
    expect(checkingLine(["your best sellers and stock"])).toBe("Peakhour is checking your best sellers and stock.");
    expect(checkingLine(["holidays and shopping days in India", "questions customers ask"])).toBe("Peakhour is checking holidays and shopping days in India and questions customers ask.");
    expect(checkingLine(["holidays and shopping days in India", "your best sellers and stock", "questions customers ask"])).toBe(
      "Peakhour is checking holidays and shopping days in India, your best sellers and stock, and questions customers ask.",
    );
  });
  it("never changes case, drops a trailing full stop, and is null for nothing", () => {
    expect(checkingLine(["Instagram comments"])).toBe("Peakhour is checking Instagram comments.");
    expect(checkingLine(["UK holidays."])).toBe("Peakhour is checking UK holidays.");
    expect(checkingLine([])).toBeNull();
    expect(checkingLine(["  "])).toBeNull();
  });
  it("skips non-strings and does not throw on a non-array", () => {
    expect(checkingLine([null, 3, "x"])).toBe("Peakhour is checking x.");
    expect(checkingLine("x")).toBeNull();
    expect(checkingLine(undefined)).toBeNull();
  });
});

describe("ideas answer helpers", () => {
  const u = { key: "country", title: "Add your country", line: "Then more", href: "/dashboard/settings", verb: "Add" };
  it("keeps good unlock rows and drops bad ones", () => {
    expect(readableUnlock([u, { ...u, href: "//evil.example" }, { ...u, href: "https://evil.example" }, { ...u, key: 3 }, { ...u, line: undefined }, null])).toEqual([u]);
    expect(readableUnlock("x")).toEqual([]);
  });
  it("dismissing the last idea clears failed, so no error shows", () => {
    const idea = { key: "i:1", title: "t", evidence: "e", facts: [], button: { label: "Go", peaks: null, href: "/x" }, source: "season" as const };
    const next = withoutIdea({ ideas: [idea], generatedAt: "", failed: ["questions"] }, "i:1");
    expect(next?.ideas).toEqual([]);
    expect(next?.failed).toEqual([]);
    expect(withoutIdea(undefined, "i:1")).toBeUndefined();
  });
});

describe("RC2-PREFILL: one home per job, the store unlock and the Setup card", () => {
  const store = { key: "store" as const, title: "Connect your store", line: "Then ideas can use your best sellers and stock", href: "/dashboard/integrations", verb: "Connect" };
  const country = { key: "country" as const, title: "Add your country", line: "Then Peakhour can plan for the holidays", href: "/dashboard/settings/business", verb: "Add" };
  const setup = (done: boolean | null, relevant = true) => ({ steps: [{ key: "store" as const, done, relevant }, { key: "team" as const, done: false, relevant: true }], doneCount: 0, relevantCount: 2, accountsConnected: null, generatedAt: "2026-12-23T00:00:00Z" });
  it("drops the store row while the card is shown with an open store step; the country row stays", () => {
    expect(unlockWithoutSetupDuplicates([store, country], setup(false), true)).toEqual([country]);
  });
  it("keeps it when the card is hidden, the step is done or not relevant, or setup is unread", () => {
    expect(unlockWithoutSetupDuplicates([store, country], setup(false), false)).toEqual([store, country]);
    expect(unlockWithoutSetupDuplicates([store, country], setup(true), true)).toEqual([store, country]);
    expect(unlockWithoutSetupDuplicates([store, country], setup(false, false), true)).toEqual([store, country]);
    expect(unlockWithoutSetupDuplicates([store, country], undefined, true)).toEqual([store, country]);
  });
});
