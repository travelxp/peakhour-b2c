import { describe, it, expect } from "vitest";
import { AREA_CHOICES, AREAS_FALLBACK_LINE, ROLE_CHOICES, ROLE_LINE, TIME_CHOICES, areaLabel, areasOf, clockWords, dailyAtFor, linkWords, peopleWords, personName, roleChangedWords, roleLabel, tellingWords } from "@/lib/team-areas";

describe("Team words", () => {
  it("a stored editor is shown as Member; viewer keeps its name; unknown stays as is", () => {
    expect(roleLabel("editor")).toBe("Member");
    expect(roleLabel("owner")).toBe("Owner");
    expect(roleLabel("viewer")).toBe("Viewer");
    expect(roleLabel("zzz")).toBe("zzz");
    expect(ROLE_CHOICES.map((c) => c.value)).toEqual(["admin", "editor", "viewer"]);
  });
  it("the role line and the fallback line are the drawn words", () => {
    expect(ROLE_LINE).toBe("Owner and Admin can change settings, connect accounts and spend. Members work their queues and approve drafts.");
    expect(AREAS_FALLBACK_LINE).toBe("If nobody is in an area, its queue goes to the owner.");
  });
  it("clock and telling words match the drawing", () => {
    expect(clockWords("09:00")).toBe("9:00");
    expect(clockWords("18:30")).toBe("18:30");
    expect(tellingWords({ mode: "now" })).toBe("Told at once");
    expect(tellingWords({ mode: "daily", at: "09:00" })).toBe("Daily summary at 9:00");
  });
  it("offers every half hour, 48 of them, and only those", () => {
    expect(TIME_CHOICES).toHaveLength(48);
    expect(TIME_CHOICES[0]).toEqual({ value: "00:00", label: "0:00" });
    expect(TIME_CHOICES[47].value).toBe("23:30");
    expect(TIME_CHOICES.every((t) => /^(?:[01]\d|2[0-3]):(?:00|30)$/.test(t.value))).toBe(true);
  });
  it("names an area's people, or who covers an empty area", () => {
    expect(peopleWords({ people: [{ userId: "a", name: "Anjali" }, { userId: "b", name: "Joseph" }], coveredByOwner: false } as never, "Asha")).toBe("Anjali, Joseph");
    expect(peopleWords({ people: [], coveredByOwner: true }, "Asha")).toBe("Nobody yet. Goes to Asha");
    expect(peopleWords({ people: [], coveredByOwner: true }, null)).toBe("Nobody yet. Goes to the owner");
    expect(peopleWords({ people: [], coveredByOwner: false }, "Asha")).toBe("Nobody yet");
  });
  it("areasOf keeps list order and drops unknowns", () => {
    expect(areasOf({ areas: ["content", "bogus", "support"] } as never)).toEqual(["support", "content"]);
    expect(areasOf({ areas: undefined })).toEqual([]);
    expect(areaLabel("sales")).toBe("Sales");
    expect(AREA_CHOICES.map((c) => c.value)).toEqual(["support", "sales", "content", "owner"]);
  });
  it("a person with no name shows their email", () => {
    expect(personName({ name: " ", email: "a@b.co" })).toBe("a@b.co");
    expect(personName({ name: "Asha", email: "a@b.co" })).toBe("Asha");
  });
});

describe("linkWords", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  it("says the days the api's expiresAt leaves, never a fixed 7", () => {
    expect(linkWords("2026-12-29T10:00:00Z", now)).toBe("a link that works for 7 days");
    expect(linkWords("2026-12-25T10:00:00Z", now)).toBe("a link that works for 3 days");
    expect(linkWords("2026-12-22T20:00:00Z", now)).toBe("a link that works for 1 day");
    // to the nearest whole day, never fewer than one: a fresh 7-day link (7 days less 300 ms on the clock) says 7, not 6
    expect(linkWords(new Date(now + 7 * 86_400_000 - 300).toISOString(), now)).toBe("a link that works for 7 days");
    expect(linkWords("2026-12-23T08:00:00Z", now)).toBe("a link that works for 1 day");
  });
  it("promises no number without a usable time", () => {
    expect(linkWords(undefined, now)).toBe("a link to join");
    expect(linkWords("not a date", now)).toBe("a link to join");
    expect(linkWords("2026-12-20T10:00:00Z", now)).toBe("a link to join");
  });
});

describe("peopleWords names", () => {
  it("falls back to the email when there is no name, and leaves out a person with neither", () => {
    expect(peopleWords({ people: [{ userId: "a", name: "  ", email: "a@x.co" }, { userId: "b", name: "" }, { userId: "c", name: "Joseph" }], coveredByOwner: false }, null)).toBe("a@x.co, Joseph");
    expect(peopleWords({ people: [{ userId: "b", name: " " }], coveredByOwner: false }, null)).toBe("Nobody yet");
    // a blank owner name reads "the owner", never "Goes to  "
    expect(peopleWords({ people: [], coveredByOwner: true }, "  ")).toBe("Nobody yet. Goes to the owner");
    expect(peopleWords({ people: [], coveredByOwner: true }, "")).toBe("Nobody yet. Goes to the owner");
  });
});

describe("roleChangedWords", () => {
  it("\u2605A CHANGE TO VIEWER SAYS THE PERSON'S AREAS WERE CLEARED, once; no other change says anything extra", () => {
    const joseph = { name: "Joseph", email: "j@x.co", areas: ["support"] as never };
    expect(roleChangedWords("viewer", joseph)).toBe("Role updated. A Viewer holds no area, so Joseph's areas were cleared.");
    // nothing to clear, another role, or nobody known: the plain line
    expect(roleChangedWords("viewer", { ...joseph, areas: [] })).toBe("Role updated");
    expect(roleChangedWords("admin", joseph)).toBe("Role updated");
    expect(roleChangedWords("viewer", undefined)).toBe("Role updated");
  });
});

describe("dailyAtFor", () => {
  it("keeps an area's own time, else the api's default, else 09:00", () => {
    expect(dailyAtFor({ mode: "daily", at: "17:30" }, "09:00")).toBe("17:30");
    expect(dailyAtFor({ mode: "now" }, "10:00")).toBe("10:00");
    expect(dailyAtFor({ mode: "now" }, undefined)).toBe("09:00");
    expect(dailyAtFor({ mode: "now" }, "")).toBe("09:00");
  });
});
