import { describe, expect, it } from "vitest";
import { categoryWords, filterTickets, isDone, parseCategory, parseStatusFilter, statusCounts, statusWords } from "./tickets-view";

const T = (status: string, category: string) => ({ status, category });
const tickets = [T("pending", "bug"), T("acknowledged", "feature"), T("in_progress", "bug"), T("resolved", "bug"), T("closed", "question")];

describe("tickets view", () => {
  it("Open is pending, acknowledged and in progress; Done is resolved and closed", () => {
    expect(filterTickets(tickets, "open", null)).toHaveLength(3);
    expect(filterTickets(tickets, "done", null)).toHaveLength(2);
    expect(filterTickets(tickets, "all", null)).toHaveLength(5);
  });
  it("a status the page does not know is still open and keeps its own words", () => {
    expect(isDone("waiting_on_you")).toBe(false);
    expect(statusWords("waiting_on_you").label).toBe("waiting on you");
    expect(categoryWords("praise").label).toBe("praise");
  });
  it("the kind filter narrows both the list and the chip counts", () => {
    expect(filterTickets(tickets, "all", "bug")).toHaveLength(3);
    expect(statusCounts(tickets, "bug")).toEqual({ all: 3, open: 2, done: 1 });
    expect(statusCounts(tickets, null)).toEqual({ all: 5, open: 3, done: 2 });
  });
  it("a stale or unknown address value means All, never a hidden list", () => {
    expect(parseStatusFilter("nonsense")).toBe("all");
    expect(parseStatusFilter(null)).toBe("all");
    expect(parseStatusFilter("open")).toBe("open");
    expect(parseCategory("nonsense")).toBeNull();
    expect(parseCategory("bug")).toBe("bug");
  });
  it("every status has a word, so colour is never the only signal", () => {
    for (const s of ["pending", "acknowledged", "in_progress", "resolved", "closed"]) expect(statusWords(s).label.length).toBeGreaterThan(0);
    expect(statusWords("in_progress").label).toBe("In progress");
  });
});
