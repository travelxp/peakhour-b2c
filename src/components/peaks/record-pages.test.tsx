// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";
import { recordParams, recordRows, summaryCsv, timesChange, usedChange, type MonthlySummary, type RecordLine } from "@/lib/peaks-record";

/** "Every charge" and "Monthly summary" through the real components, with the reads replaced (owner approved the drawing 2027-01-01). */
const h = vi.hoisted(() => ({
  search: "",
  zone: { kind: "zone", zone: "Asia/Kolkata" } as unknown,
  record: {} as Record<string, unknown>,
  summary: {} as Record<string, unknown>,
  email: { read: {}, set: { isPending: false, mutate: () => {} } } as { read: Record<string, unknown>; set: Record<string, unknown> },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), usePathname: () => "/dashboard/peaks/charges", useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/support/report-this-button", () => ({ ReportThisButton: () => null }));
vi.mock("@/providers/business-zone-provider", () => ({ PickZonePrompt: () => <div data-slot="zone-unset" /> }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useTeamTimeZone: () => h.zone }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ businesses: [{ _id: "k", name: "Kochi" }, { _id: "t", name: "Thrissur" }] }) }));
vi.mock("@/hooks/use-peaks-record", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-peaks-record")>()),
  usePeaksRecord: () => h.record,
  useMonthlySummary: () => h.summary,
  useMonthlyEmail: () => h.email,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { EveryCharge } = await import("./every-charge");
const { MonthlySummaryPage } = await import("./monthly-summary");

const line = (over: Partial<RecordLine> = {}): RecordLine => ({ id: "r1", at: "2026-12-31T09:02:00.000Z", task: "Blog draft", credits: 250, kind: "charge", status: "charged", businessName: "Kochi", scope: "business", startedBy: { kind: "person", name: "Anjali" }, area: "content", ...over });
const figures: MonthlySummary = {
  month: "2026-12",
  timeZone: "Asia/Kolkata",
  running: false,
  businesses: [{ id: "k", name: "Kochi" }, { id: "t", name: "Thrissur" }],
  totals: { charged: 6730, givenBack: 150, givenBackLines: 1, used: 6580, pieces: 412, byPerson: 3820, estimated: false },
  freeJobs: 96,
  added: { plan: null, bought: 0, bonus: 0 },
  byBusiness: [{ id: "k", scope: "business", name: "Kochi", peaks: 4730 }],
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
  h.zone = { kind: "zone", zone: "Asia/Kolkata" };
  h.record = pages([line()]);
  h.summary = answered(figures);
  h.email = { read: answered({ on: true, preview: { subject: "Table Story used 6,580 Peaks in December 2026", lines: ["They paid for 412 pieces of work."] } }), set: { isPending: false, mutate: vi.fn() } };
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
    expect(out).toContain("Anjali");
    expect(out).toContain("31 Dec, 14:32");
    expect(out).toContain("-250");
    expect(out).toContain("412 pieces of work");
    expect(out).toContain("96 jobs");
    expect(out).toContain("Thrissur");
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

  it("draws nothing dated without the business's zone", () => {
    h.zone = { kind: "unset" };
    const out = draw(<EveryCharge />);
    expect(host.querySelector('[data-slot="zone-unset"]')).not.toBeNull();
    expect(out).not.toContain("Blog draft");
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
    expect(out).toContain("Table Story used 6,580 Peaks");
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
