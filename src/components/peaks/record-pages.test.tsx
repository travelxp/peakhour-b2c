// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";
import { recordParams, recordRows, summaryCsv, timesChange, usedChange, type MonthlySummary, type RecordLine } from "@/lib/peaks-record";

/** "Every charge" and "Monthly summary" through the real components, with the reads replaced (owner approved the drawing 2027-01-01). */
const h = vi.hoisted(() => ({
  search: "",
  zone: {} as Record<string, unknown>,
  record: {} as Record<string, unknown>,
  summary: {} as Record<string, unknown>,
  email: { read: {}, set: { isPending: false, mutate: () => {} } } as { read: Record<string, unknown>; set: Record<string, unknown> },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), usePathname: () => "/dashboard/peaks/charges", useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/support/report-this-button", () => ({ ReportThisButton: () => null }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ businesses: [{ _id: "k", name: "Harbour" }, { _id: "t", name: "Uptown" }] }) }));
vi.mock("@/hooks/use-peaks-record", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-peaks-record")>()),
  useMonthZone: () => h.zone,
  usePeaksRecord: () => h.record,
  useMonthlySummary: () => h.summary,
  useMonthlyEmail: () => h.email,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { EveryCharge } = await import("./every-charge");
const { MonthlySummaryPage } = await import("./monthly-summary");

const line = (over: Partial<RecordLine> = {}): RecordLine => ({ id: "r1", at: "2026-12-31T09:02:00.000Z", task: "Blog draft", credits: 250, kind: "charge", status: "charged", businessName: "Harbour", scope: "business", startedBy: { kind: "person", name: "Sam" }, area: "content", ...over });
const figures: MonthlySummary = {
  month: "2026-12",
  timeZone: "Asia/Kolkata",
  running: false,
  businesses: [{ id: "k", name: "Harbour" }, { id: "t", name: "Uptown" }],
  totals: { charged: 6730, givenBack: 150, givenBackLines: 1, used: 6580, pieces: 412, byPerson: 3820, estimated: false },
  freeJobs: 96,
  added: { plan: null, bought: 0, bonus: 0 },
  byBusiness: [{ id: "k", scope: "business", name: "Harbour", peaks: 4730 }],
  byStarter: [{ kind: "peakhour", peaks: 2910 }],
  byArea: [{ area: "support", peaks: 620 }],
  jobs: [{ useCase: "a", name: "Draft a post", area: "content", times: 46, peaks: 1840, previousTimes: 40 }],
  previous: { month: "2026-11", used: 5870, pieces: 385 },
  priceChanges: [{ useCase: "b", job: "Blog draft", kind: "lowered", oldPeaks: 250, newPeaks: 155, date: "2026-12-10" }],
  earlier: [{ month: "2026-11", used: 5870, pieces: 385, bought: null, partial: false }],
};
const answered = (data: unknown) => ({ data, isError: false, isLoading: false, error: null, refetch: vi.fn() });
const pages = (charges: RecordLine[], extra: Record<string, unknown> = {}) => ({ ...answered({ pages: [{ charges, next: null, ...extra }] }), hasNextPage: false });
const forbidden = { data: undefined, isError: true, isLoading: false, error: new ApiError("PEAKS_OWNER_ADMIN_ONLY", "Only owners and admins can see Peaks", 403), refetch: vi.fn() };
const failed = { data: undefined, isError: true, isLoading: false, error: new ApiError("INTERNAL", "no", 500), refetch: vi.fn() };

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-02T06:00:00Z"));
  h.search = "month=2026-12";
  h.zone = answered({ timeZone: "Asia/Kolkata", own: true, businessName: "Harbour" });
  h.record = pages([line()]);
  h.summary = answered(figures);
  h.email = { read: answered({ on: true, preview: { subject: "Sample Goods used 6,580 Peaks in December 2026", lines: ["They paid for 412 pieces of work."] } }), set: { isPending: false, mutate: vi.fn() } };
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});
function draw(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host.textContent ?? "";
}

describe("Every charge", () => {
  it("lists the line with its business, who started it and the time in the business's zone, with the month's totals", () => {
    const out = draw(<EveryCharge />);
    expect(out).toContain("Blog draft");
    expect(out).toContain("Sam");
    expect(out).toContain("31 Dec, 14:32");
    expect(out).toContain("-250");
    expect(out).toContain("412 pieces of work");
    expect(out).toContain("96 jobs");
    expect(out).toContain("Uptown");
    expect(host.querySelectorAll('[data-slot="peaks-amount"]').length).toBeGreaterThan(1);
    expect(out).not.toMatch(/[₹£$]|AI credit/);
    expect(out).not.toContain("this record is partial");
  });

  it("opens a line: the price shown before, an estimate said as one, the reference and a ticket", () => {
    h.record = pages([line({ quoted: 250, estimated: true })]);
    draw(<EveryCharge />);
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Blog draft")!.click());
    const out = host.textContent!;
    expect(out).toContain("Price shown before");
    expect(out).toContain("an estimate: the exact amount was not recorded");
    expect(out).toContain("r1");
    expect(out).toContain("Raise a ticket");
  });

  it("says the record is partial only when the api says so", () => {
    h.record = pages([line()], { completeFrom: "2026-10-03T00:00:00.000Z", partialBefore: true });
    expect(draw(<EveryCharge />)).toContain("Before 3 Oct 2026 this record is partial");
  });

  it("tells a member who may see Peaks: no figures, no zero, no error", () => {
    h.record = forbidden;
    h.summary = forbidden;
    const out = draw(<EveryCharge />);
    expect(out).toContain("Only owners and admins can see Peaks");
    expect(out).toContain("Ask an owner or admin");
    expect(out).not.toContain("Couldn't load");
    expect(out).not.toContain("Charged in December");
  });

  it("a failed read is a failure with Try again, never an empty month", () => {
    h.record = failed;
    h.summary = failed;
    const out = draw(<EveryCharge />);
    expect(out).toContain("Couldn't load your charges");
    expect(out).not.toContain("No charges in this month");
  });

  it("an unread total says so, never 0", () => {
    h.summary = answered({ ...figures, totals: null, freeJobs: null });
    const out = draw(<EveryCharge />);
    expect(out).toContain("Couldn't be read");
    expect(out).not.toContain("0 jobs");
  });

  it("names the zone months are counted in, the account's", () => {
    expect(draw(<EveryCharge />)).toContain("Months are counted in Asia/Kolkata time, the time zone of Harbour.");
  });

  it("draws nothing dated until that zone is read", () => {
    h.zone = failed;
    const out = draw(<EveryCharge />);
    expect(out).toContain("Couldn't load the time zone your months are counted in");
    expect(out).not.toContain("Blog draft");
  });

  it("an empty page with more to read is not an empty month", () => {
    h.record = { ...pages([]), hasNextPage: true, fetchNextPage: vi.fn() };
    const out = draw(<EveryCharge />);
    expect(out).toContain("Nothing found yet");
    expect(out).toContain("Show more");
    expect(out).not.toContain("No charges in this month");
  });

  it("an empty answer to a filter says the filter, not the month", () => {
    h.search = "month=2026-12&kind=free";
    h.record = pages([]);
    const out = draw(<EveryCharge />);
    expect(out).toContain("Nothing matches these filters");
    expect(out).not.toContain("No charges in this month");
  });

  it.each([
    ["plan unread", { plan: null, planStatus: "unavailable", bought: 500, packsStatus: "ok", bonus: 0 }],
    ["packs unread", { plan: 1000, planStatus: "recorded", bought: null, packsStatus: "unavailable", bonus: 0 }],
    ["bonus unread", { plan: 1000, planStatus: "recorded", bought: 0, packsStatus: "ok", bonus: null }],
  ])("Peaks added with the %s is not a figure", (_name, added) => {
    h.summary = answered({ ...figures, added });
    const tile = [...(draw(<EveryCharge />), host.querySelectorAll("div"))].find((d) => d.textContent === "AddedCouldn't be read");
    expect(tile).toBeTruthy();
  });

  it("says when purchases are missing from the figure", () => {
    h.summary = answered({ ...figures, added: { plan: 1000, planStatus: "recorded", bought: 500, packsStatus: "incomplete", bonus: 0 } });
    expect(draw(<EveryCharge />)).toContain("some purchases are missing");
  });

  it("says a stopped job and a failed one as what they are", () => {
    h.record = pages([line({ status: "stopped" }), line({ id: "v1", kind: "not_charged", status: "not_charged", credits: 0, task: "Final image" })]);
    const out = draw(<EveryCharge />);
    expect(out).toContain("Stopped, charged");
    expect(out).toContain("Not charged");
  });

  it("says so far on every group of the oldest loaded day, not only the last row", () => {
    const auto = (id: string, task: string, at: string) => line({ id, at, task, startedBy: { kind: "peakhour" } });
    h.record = { ...pages([auto("1", "Reply", "2026-12-31T10:00:00Z"), auto("2", "Reply", "2026-12-31T09:00:00Z"), auto("3", "Tag", "2026-12-31T08:00:00Z"), auto("4", "Tag", "2026-12-31T07:00:00Z")]), hasNextPage: true };
    expect(draw(<EveryCharge />).match(/so far/g)).toHaveLength(2);
  });
});

describe("Monthly summary", () => {
  it("shows last month's figures, what they were compared with, the price changes and the email choice", () => {
    h.search = "";
    const out = draw(<MonthlySummaryPage />);
    expect(out).toContain("What your Peaks paid for in December 2026, for both businesses.");
    expect(out).toContain("6,580");
    expect(out).toContain("12% vs November");
    expect(out).toContain("46 × Draft a post");
    expect(out).toContain("▲ 6 more");
    expect(out).toContain("Inbox");
    expect(out).toContain("Blog draft now costs 155 Peaks");
    expect(out).toContain("Not recorded");
    expect(out).toContain("Sample Goods used 6,580 Peaks");
    expect(host.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
    expect(out).not.toMatch(/[₹£$]|AI credit/);
  });

  it("says a month still running has no summary yet", () => {
    h.search = "month=2027-01";
    expect(draw(<MonthlySummaryPage />)).toContain("This month is still running");
  });

  it("a failed part says it couldn't be read; the rest stands", () => {
    h.summary = answered({ ...figures, jobs: null, priceChanges: null });
    const out = draw(<MonthlySummaryPage />);
    expect(out).toContain("We couldn't read the jobs.");
    expect(out).toContain("We couldn't read the price changes.");
    expect(out).toContain("6,580");
  });

  it("tells a member who may see Peaks", () => {
    h.summary = forbidden;
    expect(draw(<MonthlySummaryPage />)).toContain("Only owners and admins can see Peaks");
  });

  it("a failed summary is a failure, never zeros", () => {
    h.summary = failed;
    const out = draw(<MonthlySummaryPage />);
    expect(out).toContain("Couldn't load December's summary");
    expect(out).not.toContain("Peaks used");
  });
});

describe("Monthly summary: what was kept, and what could not be read", () => {
  const end = { state: "read" as const, remaining: 18420, monthlyPeaks: 25000, topUpBalance: 0, readAt: "2026-12-31T18:35:00.000Z", onTime: true, renewed: { peaks: 25000, on: "2027-01-01" } };

  it("shows what was left at month end and the new monthly Peaks", () => {
    h.summary = answered({ ...figures, monthEnd: end });
    const out = draw(<MonthlySummaryPage />);
    expect(out).toContain("18,420");
    expect(out).toContain("of 25,000 monthly Peaks");
    expect(out).toContain("Monthly Peaks not used, ended 31 Dec");
    expect(out).toContain("New monthly Peaks on 1 Jan");
  });

  it("names the day of a late reading", () => {
    h.summary = answered({ ...figures, monthEnd: { ...end, onTime: false, readAt: "2027-01-03T06:00:00.000Z", renewed: undefined } });
    expect(draw(<MonthlySummaryPage />)).toContain("read 3 Jan, 11:30");
  });

  it("a balance that could not be read is not said as not recorded", () => {
    h.summary = answered({ ...figures, added: { plan: 1000, bought: 0, bonus: 0 }, monthEnd: null });
    const out = draw(<MonthlySummaryPage />);
    expect(out).toContain("Couldn't be read");
    expect(out).not.toContain("Not recorded");
  });

  it("an earlier month whose purchases could not be read says so; a risen price that has started says now", () => {
    h.summary = answered({
      ...figures,
      priceChanges: [{ useCase: "b", job: "Blog draft", kind: "announced", oldPeaks: 60, newPeaks: 75, date: "2027-01-01", started: true, why: "X raised what it charges, and that charge is passed on as it is." }],
      earlier: [{ month: "2026-11", used: 5870, pieces: 385, bought: null, boughtUnread: true, partial: false }],
    });
    const out = draw(<MonthlySummaryPage />);
    expect(out).toContain("purchases couldn’t be read");
    expect(out).toContain("Blog draft now costs 75 Peaks");
    expect(out).not.toContain("will cost");
    expect(out).toContain("X raised what it charges");
  });

  it("draws every amount in the email's preview with the Peaks icon", () => {
    h.email = { read: answered({ on: true, preview: { subject: "Sample Goods used 400 Peaks in December 2026", lines: ["Harbour used \uE0B0200 and Uptown \uE0B0200."] } }), set: { isPending: false, mutate: vi.fn() } };
    draw(<MonthlySummaryPage />);
    const card = host.querySelector('[aria-label="The email"]')!;
    expect(card.querySelectorAll('[data-slot="peaks-amount"]')).toHaveLength(3);
    expect(card.textContent).not.toContain("\uE0B0");
  });

  it("keeps the chosen business on the way to Every charge", () => {
    h.search = "month=2026-12&business=k";
    draw(<MonthlySummaryPage />);
    expect([...host.querySelectorAll("section a")].find((a) => a.textContent === "Every charge")!.getAttribute("href")).toBe("/dashboard/peaks/charges?month=2026-12&business=k");
  });

  it("the file never says a negative use, like the page", () => {
    expect(summaryCsv({ ...figures, totals: { ...figures.totals!, used: -40 } })).toContain('"Peaks used",0');
  });
});

describe("on a phone, sources over every page, unknown plan Peaks and the file", () => {
  const added = (over: Record<string, unknown>) => ({ plan: 5000, planStatus: "recorded", bought: 500, packsStatus: "ok", bonus: 0, ...over });
  const tile = () => [...host.querySelectorAll('[data-slot="tile"]')].find((t) => t.textContent!.startsWith("Added"))!.textContent!;
  const hidden = (el: Element) => el.className.split(" ").includes("hidden") && el.className.includes("sm:table-cell");

  it("a line on a phone is the work, its Peaks and status, with the rest on a second line", () => {
    draw(<EveryCharge />);
    const table = host.querySelector("table")!;
    expect(table.className.split(" ")).not.toContain("min-w-160");
    expect([...table.querySelectorAll("thead th")].filter((c) => !hidden(c)).map((c) => c.textContent)).toEqual(["What was done", "Peaks"]);
    const shown = [...table.querySelectorAll("tbody tr td")].filter((c) => !hidden(c));
    expect(shown).toHaveLength(2);
    expect(shown[0].querySelector('[data-slot="line-more"]')!.textContent).toBe("31 Dec, 14:32 · Harbour · Sam");
    expect(shown[1].textContent).toContain("-250");
    expect(shown[1].textContent).toContain("Charged");
  });

  it("the most used jobs on a phone are the job, times and Peaks", () => {
    draw(<MonthlySummaryPage />);
    const table = host.querySelector('[aria-label="Most used jobs"] table')!;
    expect(table.className.split(" ")).not.toContain("min-w-136");
    expect([...table.querySelectorAll("thead th")].filter((c) => !hidden(c)).map((c) => c.textContent)).toEqual(["Job", "Times", "Peaks"]);
    expect([...table.querySelectorAll("tbody tr td")].filter((c) => !hidden(c))).toHaveLength(3);
  });

  it("a tile has no stray dash before a figure that is not a change", () => {
    draw(<MonthlySummaryPage />);
    for (const t of [...host.querySelectorAll('[data-slot="tile"]')].filter((el) => /^(Pieces of work|Started by your team)/.test(el.textContent!))) {
      expect(t.textContent).not.toContain("–");
      expect(t.textContent).toContain("Peaks");
    }
  });

  it("a later page that could not read a source is said", () => {
    h.record = { ...answered({ pages: [{ charges: [line()], next: "a", added: { plan: "recorded", packs: "ok" } }, { charges: [], next: null, added: { plan: "recorded", packs: "unavailable" } }] }), hasNextPage: false };
    expect(draw(<EveryCharge />)).toContain("Some Peaks added could not be read");
  });

  it("shows no figure while the plan's part is not known", () => {
    h.summary = answered({ ...figures, added: added({ plan: null, planStatus: "current_period_only", bought: 0 }) });
    draw(<EveryCharge />);
    expect(tile()).toBe("AddedMonthly Peaks not recorded");
  });

  it("says a plan that has not renewed this month apart from one not recorded", () => {
    h.summary = answered({ ...figures, added: added({ plan: null, planStatus: "not_renewed_yet" }) });
    draw(<EveryCharge />);
    expect(tile()).toContain("+500");
    expect(tile()).toContain("monthly Peaks not renewed yet this month");
  });

  it("says the email is not sent when account emails are off, only while its own switch is on", () => {
    const said = (data: object) => {
      h.email = { read: answered(data), set: { isPending: false, mutate: vi.fn() } };
      draw(<MonthlySummaryPage />);
      return host.textContent!.includes("Your account emails are off, so this is not sent.");
    };
    expect(said({ on: true, accountOff: true })).toBe(true);
    expect([said({ on: true, accountOff: false }), said({ on: true }), said({ on: false, accountOff: true })]).toEqual([false, false, false]);
  });

  it("offers no file while the month runs, and the file says when it is so far or estimated", () => {
    const button = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Download")!;
    h.summary = answered({ ...figures, running: true });
    draw(<MonthlySummaryPage />);
    expect(button().disabled).toBe(true);
    const csv = summaryCsv({ ...figures, running: true, totals: { ...figures.totals!, estimated: true } });
    expect(csv).toContain("So far: this month is still running");
    expect(csv).toContain("Includes estimates");
    expect(summaryCsv(figures)).not.toMatch(/So far|estimates/);
  });
});

describe("the record's words", () => {
  const filters = { month: "2026-12", business: "", area: "", startedBy: "", kind: "", q: "" };
  it("asks for free work and Peaks added only with no Kind chosen", () => {
    expect(recordParams(filters)).toEqual({ month: "2026-12", include: "free,added" });
    expect(recordParams({ ...filters, kind: "free", q: " blog " })).toEqual({ month: "2026-12", kind: "free", q: "blog" });
  });

  it("groups a day of the same work Peakhour did by itself, never a person's", () => {
    const auto = (id: string, at: string) => line({ id, at, task: "Store assistant reply", startedBy: { kind: "peakhour" } });
    const rows = recordRows([auto("1", "2026-12-31T10:00:00Z"), line({ id: "2" }), line({ id: "3" }), auto("4", "2026-12-31T05:00:00Z"), auto("5", "2026-12-30T05:00:00Z")], "Asia/Kolkata");
    expect(rows.map((r) => r.lines.map((l) => l.id))).toEqual([["1", "4"], ["2"], ["3"], ["5"]]);
  });

  it("compares with the month before only when there is one", () => {
    expect([timesChange(46, 40), timesChange(1, 81), timesChange(3, 3), timesChange(3, null)]).toEqual(["▲ 6 more", "▼ 80 fewer", "same", ""]);
    expect([usedChange(6580, 5870), usedChange(10, 0), usedChange(10, undefined)]).toEqual([12, null, null]);
  });

  it("writes a part that could not be read into the file as such, and guards a formula", () => {
    const csv = summaryCsv({ ...figures, totals: null, jobs: [{ useCase: "x", name: "=HYPERLINK(1)", area: null, times: 1, peaks: 5, previousTimes: null }] });
    expect(csv).toContain('"Peaks used","Could not be read"');
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
  });
});
