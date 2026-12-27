import { describe, expect, it } from "vitest";
import { shipByNote, coverageBanner, datesFromRows, duplicateYear, groupHolidays, holidayWhen, nextYearToAdd, type SeasonalEvent } from "./holiday-view";

const NOW = new Date("2026-12-21T10:00:00Z");
const ev = (name: string, month: number, dates?: Record<string, string>, status?: SeasonalEvent["status"]): SeasonalEvent => ({ name, month, ...(dates ? { dates } : {}), ...(status ? { status } : {}) });

describe("holidayWhen", () => {
  it("a saved date for this year that is today or later wins", () => {
    expect(holidayWhen(ev("Christmas", 12, { "2026": "2026-12-25" }), NOW)).toMatchObject({ exact: true, passedThisYear: false, targetMs: Date.UTC(2026, 11, 25) });
  });
  it("a passed saved date with next year's saved is past this year, next one exact", () => {
    expect(holidayWhen(ev("Diwali", 11, { "2026": "2026-11-08", "2027": "2027-10-29" }), NOW)).toMatchObject({ exact: true, passedThisYear: true, nextYear: 2027, passedMs: Date.UTC(2026, 10, 8) });
  });
  it("a passed saved date with no next year says only the month is known", () => {
    const w = holidayWhen(ev("Fair", 11, { "2026": "2026-11-14" }), NOW);
    expect(w).toMatchObject({ exact: false, passedThisYear: true, needsNextYearDate: true, nextYear: 2027, targetMs: Date.UTC(2027, 10, 1) });
  });
  it("a month-only date this month is today, a finished month is next year", () => {
    expect(holidayWhen(ev("A", 12), NOW).targetMs).toBe(Date.UTC(2026, 11, 21));
    expect(holidayWhen(ev("B", 3), NOW)).toMatchObject({ passedThisYear: true, targetMs: Date.UTC(2027, 2, 1) });
  });
});

describe("groupHolidays", () => {
  const events = [
    ev("Christmas", 12, { "2026": "2026-12-25" }),
    ev("Republic Day", 1, { "2027": "2027-01-26" }),
    ev("Holi", 3, { "2027": "2027-03-04" }),
    ev("Diwali", 11, { "2026": "2026-11-08" }),
    ev("New Year", 1, { "2026": "2026-01-01", "2027": "2027-01-01" }),
    ev("Founders", 5, undefined, "postponed"),
    ev("Gone", 6, undefined, "cancelled"),
    ev("Eid", 3, { "2027": "2027-03-21" }, "tentative"),
  ];
  const g = groupHolidays(events, NOW);
  it("splits next 60 days, later, and one closed section for past, postponed and cancelled", () => {
    expect(g.next.map((i) => i.event.name)).toEqual(["Christmas", "New Year", "Republic Day"]);
    expect(g.later.map((i) => i.event.name)).toEqual(["Holi", "Eid"]);
    expect(g.closed.map((i) => i.event.name).sort()).toEqual(["Diwali", "Founders", "Gone"]);
  });
  it("a date that passed this year but has a later date saved lands by that date, not in the closed section (New Year on 21 Dec 2026)", () => {
    const ny = [...g.next, ...g.later].find((i) => i.event.name === "New Year")!;
    expect(ny.when.targetMs).toBe(Date.UTC(2027, 0, 1));
    expect(ny.daysAway).toBe(11);
    expect(ny.when.passedMs).toBe(Date.UTC(2026, 0, 1));
    expect(g.closed.some((i) => i.event.name === "New Year")).toBe(false);
  });
  it("a date that passed with only its month known is closed", () => {
    const only = groupHolidays([ev("Fair", 11, { "2026": "2026-11-14" })], NOW);
    expect(only.closed.map((i) => i.event.name)).toEqual(["Fair"]);
  });
  it("a pure month-only item whose month has passed is grouped by next year's month, not closed (New Year {month:1} on 21 Dec 2026 is in Next 60 days)", () => {
    const m = groupHolidays([ev("New Year", 1), ev("Spring fair", 3), ev("Autumn fair", 10)], NOW);
    expect(m.next.map((i) => i.event.name)).toEqual(["New Year"]);
    expect(m.next[0].daysAway).toBe(11);
    expect(m.later.map((i) => i.event.name)).toEqual(["Spring fair", "Autumn fair"]);
    expect(m.closed).toEqual([]);
  });
  it("a date that is not sure stays in the live lists", () => {
    expect([...g.next, ...g.later].some((i) => i.event.name === "Eid")).toBe(true);
  });
  it("keeps the saved position of each date so an edit splices the right one", () => {
    expect(g.later[0].index).toBe(2);
  });
});

describe("coverageBanner", () => {
  const g = groupHolidays([ev("Christmas", 12, { "2026": "2026-12-25" }), ev("New Year", 1, { "2027": "2027-01-01" }), ev("Pongal", 1, { "2027": "2027-01-14" }), ev("Republic Day", 1, { "2027": "2027-01-26" })], NOW);
  it("counts the dates with no idea among the next four and names the first", () => {
    const b = coverageBanner(g, (k) => (k.startsWith("Christmas") || k.startsWith("New Year") ? 1 : 0), () => true);
    expect(b).toEqual({ uncovered: 2, of: 4, firstName: "Pongal", firstWhen: "on Thu 14 Jan" });
  });
  it("says nothing when the idea counts have not answered", () => {
    expect(coverageBanner(g, () => null, () => true)).toBeNull();
  });
  it("ignores a date that makes no ideas, and says nothing when every date is covered", () => {
    expect(coverageBanner(g, () => 0, () => false)).toBeNull();
    expect(coverageBanner(g, () => 2, () => true)).toBeNull();
  });
});

describe("shipByNote", () => {
  it("says the day, and nothing for no date or a bad one", () => {
    expect(shipByNote({ shipBy: "2026-12-28" }, NOW)).toBe("orders must ship by 28 Dec");
    expect(shipByNote({ shipBy: "2026-12-21" }, NOW)).toBe("orders must ship by 21 Dec");
    expect(shipByNote({ shipBy: "2026-12-18" }, NOW)).toBeNull();
    expect(shipByNote({})).toBeNull();
    expect(shipByNote({ shipBy: "soon" })).toBeNull();
  });
});

describe("year rows", () => {
  it("finds the year that is in the list twice", () => {
    expect(duplicateYear([{ rowId: "a", year: "2026", date: "2026-02-12" }, { rowId: "b", year: "2027", date: "2027-02-12" }, { rowId: "c", year: "2026", date: "2026-03-01" }])).toBe("2026");
    expect(duplicateYear([{ rowId: "a", year: "2026", date: "" }, { rowId: "b", year: "2027", date: "" }])).toBeNull();
  });
  it("builds the saved dates from finished rows only, and offers the year after the latest", () => {
    const rows = [{ rowId: "a", year: "2026", date: "2026-02-12" }, { rowId: "b", year: "2027", date: "" }];
    expect(datesFromRows(rows)).toEqual({ "2026": "2026-02-12" });
    expect(nextYearToAdd(rows, NOW)).toBe("2028");
    expect(nextYearToAdd([], NOW)).toBe("2026");
  });
});
