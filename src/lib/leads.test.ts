import { describe, expect, it } from "vitest";
import type { InboxItem } from "@/lib/api/inbox";
import { bucketOf, chipCounts, isLeadItem, leadsForChip, mergeLeads, noFormLeadYet, replyClock, sourceCounts, toLeadRow } from "./leads";

const NOW = new Date("2026-12-05T10:00:00Z");
const item = (over: Partial<InboxItem> = {}): InboxItem => ({ _id: "1", source: "linkedin", kind: "lead", priority: "normal", status: "queued", createdAt: "2026-12-04T10:00:00Z", ...over });

describe("which inbox rows are leads", () => {
  it("takes form leads and buying comments, and nothing else", () => {
    expect(isLeadItem({ kind: "lead" })).toBe(true);
    expect(isLeadItem({ kind: "question", category: "lead" })).toBe(true);
    expect(isLeadItem({ kind: "question", category: "other" })).toBe(false);
    expect(isLeadItem({ kind: "review" })).toBe(false);
  });
});

describe("buckets and chips", () => {
  it("queued and being handled wait on you; a customer's turn is its own; resolved and closed are done", () => {
    expect(bucketOf("queued")).toBe("waiting_you");
    expect(bucketOf("in_review")).toBe("waiting_you");
    expect(bucketOf("waiting_on_customer")).toBe("waiting_customer");
    expect(bucketOf("resolved")).toBe("done");
    expect(bucketOf("closed")).toBe("done");
  });
  it("Mine needs an assignee equal to the signed-in user and is never a done lead", () => {
    const rows = mergeLeads([item({ _id: "a", assignedToId: "u1" }), item({ _id: "b", assignedToId: "u1", status: "resolved" }), item({ _id: "c" })], [], NOW);
    expect(leadsForChip(rows, "mine", "u1").map((r) => r.id)).toEqual(["a"]);
    expect(leadsForChip(rows, "mine", undefined)).toEqual([]);
    expect(chipCounts(rows, "u1")).toEqual({ waiting_you: 2, waiting_customer: 0, done: 1, mine: 1 });
  });
});

describe("merging the two reads", () => {
  it("shows each lead once, hot first, newest first within a priority, and drops non-leads", () => {
    const rows = mergeLeads(
      [item({ _id: "old-normal", createdAt: "2026-11-01T00:00:00Z" }), item({ _id: "hot", priority: "urgent", createdAt: "2026-10-01T00:00:00Z" })],
      [item({ _id: "new-normal", kind: "question", category: "lead", createdAt: "2026-12-01T00:00:00Z" }), item({ _id: "chatter", kind: "question" }), item({ _id: "hot", kind: "lead" })],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["hot", "new-normal", "old-normal"]);
  });
});

describe("the reply clock", () => {
  const due = (iso: string, over: Partial<InboxItem> = {}) => ({ status: "queued" as const, sla: { firstResponseDueAt: iso }, ...over });
  it("says overdue, within the hour, or within N hours", () => {
    expect(replyClock(due("2026-12-05T09:00:00Z"), NOW)).toBe("reply overdue");
    expect(replyClock(due("2026-12-05T10:20:00Z"), NOW)).toBe("reply within the hour");
    expect(replyClock(due("2026-12-05T13:00:00Z"), NOW)).toBe("reply within 3h");
  });
  it("is silent once someone replied, or when the lead is not queued", () => {
    expect(replyClock({ status: "queued", sla: { firstResponseDueAt: "2026-12-05T13:00:00Z", firstRespondedAt: "2026-12-05T09:00:00Z" } }, NOW)).toBeNull();
    expect(replyClock(due("2026-12-05T13:00:00Z", { status: "in_review" }), NOW)).toBeNull();
  });
});

describe("rows", () => {
  it("names a lead by contact, falls back to words, and reads the score without inventing one", () => {
    const named = toLeadRow(item({ contact: { name: "Hotel Malabar" }, lead: { externalLeadId: "x", score: 86, qualified: true } }), NOW);
    expect(named.name).toBe("Hotel Malabar");
    expect(named.score).toBe(86);
    expect(named.qualified).toBe(true);
    const bare = toLeadRow(item({ kind: "question", category: "lead", subject: "Comment lead — asked a price" }), NOW);
    expect(bare.name).toBe("Someone who wants to buy");
    expect(bare.snippet).toBe("asked a price");
    expect(bare.score).toBeNull();
    expect(bare.qualified).toBeNull();
  });
});

describe("the never-delivered banner and the sources", () => {
  it("claims nothing until the read succeeded, and ignores test leads", () => {
    expect(noFormLeadYet(false, [])).toBe(false);
    expect(noFormLeadYet(true, [])).toBe(true);
    expect(noFormLeadYet(true, mergeLeads([item({ lead: { externalLeadId: "x", testLead: true } })], [], NOW))).toBe(true);
    expect(noFormLeadYet(true, mergeLeads([item()], [], NOW))).toBe(false);
    expect(noFormLeadYet(true, mergeLeads([], [item({ kind: "question", category: "lead" })], NOW))).toBe(true);
  });
  it("counts only the last 28 days per source", () => {
    const rows = mergeLeads([item({ _id: "f1" }), item({ _id: "f2", createdAt: "2026-09-01T00:00:00Z" })], [item({ _id: "c1", kind: "question", category: "lead" })], NOW);
    expect(sourceCounts(rows, NOW, 28)).toEqual({ form: 1, comment: 1 });
  });
});
