import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APPROVAL_LINE, APPROVALS_BEGIN, APPROVALS_END, formatApprovalLine, parseApprovalsSource } from "./approvals-format";
import { PAGE_APPROVALS } from "./approvals";
import { PAGES } from "./pages";
import { capabilitiesSatisfied, currentContentHash } from "./publish";

const SOURCE = readFileSync(path.resolve(__dirname, "approvals.ts"), "utf8");

describe("approvals.ts, the file the api edits by text", () => {
  it("parses with the line format the api relies on, and the parse equals the exported rows", () => {
    expect(parseApprovalsSource(SOURCE)).toEqual(PAGE_APPROVALS);
  });

  it("holds one object per line between the two marker lines, sorted by pageId, one row per page", () => {
    const lines = SOURCE.split(/\r?\n/);
    const a = lines.findIndex((l) => l.trim() === APPROVALS_BEGIN);
    const b = lines.findIndex((l) => l.trim() === APPROVALS_END);
    expect(a).toBeGreaterThan(0);
    const body = lines.slice(a + 1, b);
    expect(body.length).toBe(PAGE_APPROVALS.length);
    for (const l of body) expect(l, l).toMatch(APPROVAL_LINE);
    const ids = PAGE_APPROVALS.map((r) => r.pageId);
    expect(ids).toEqual([...ids].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("round-trips a row through the one formatter, and refuses a line that is not that shape", () => {
    const row = { pageId: "x.y", contentHash: `sha256:${"a".repeat(64)}`, reviewer: "Asha Rao", approvedAt: "2026-11-16", source: "cms" as const };
    expect(APPROVAL_LINE.exec(formatApprovalLine(row))).not.toBeNull();
    expect(parseApprovalsSource(`${APPROVALS_BEGIN}\n${formatApprovalLine(row)}\n${APPROVALS_END}`)).toEqual([row]);
    expect(() => parseApprovalsSource(`${APPROVALS_BEGIN}\n  { pageId: "x", reviewer: "a" },\n${APPROVALS_END}`)).toThrow(/row format/);
    expect(() => parseApprovalsSource("no markers")).toThrow(/markers/);
    // A reviewer name with a double quote would break the line, so the format refuses it.
    expect(APPROVAL_LINE.test(formatApprovalLine({ ...row, reviewer: 'A "B"' }))).toBe(false);
  });

  // A placeholder row is the owner's dev-only sign-off: dated from the capability records (2026-11-15), or later when the owner
  // re-approved a page whose copy changed (2026-11-26: five pages' "AI credits" wording became Peaks).
  // A cms row is what the api writes when a person approves in the CMS: it carries that person's name, not "owner".
  it("names only registry pages, at the current hash, each a placeholder by owner or a CMS approval by a named person, dated on or after the capability records", () => {
    const ids = new Set(PAGES.map((p) => p.pageId));
    for (const r of PAGE_APPROVALS) {
      expect(ids.has(r.pageId), r.pageId).toBe(true);
      expect(r.contentHash, r.pageId).toBe(currentContentHash(r.pageId));
      expect(["placeholder", "cms"], r.pageId).toContain(r.source);
      if (r.source === "placeholder") expect(r.reviewer, r.pageId).toBe("owner");
      else expect(r.reviewer.trim().length > 0 && r.reviewer !== "owner", r.pageId).toBe(true);
      expect(r.approvedAt >= "2026-11-15" && r.approvedAt <= new Date().toISOString().slice(0, 10), `${r.pageId} ${r.approvedAt}`).toBe(true);
    }
  });

  // Seeded with the 54 pages published before approvals began; a CMS approval may add a page that was in review.
  it("covers every page published before approvals began (54), and only CMS approvals add to them", () => {
    const before = PAGES.filter((p) => p.editorialStatus === "published" && p.indexable && capabilitiesSatisfied(p)).map((p) => p.pageId).sort();
    expect(before).toHaveLength(54);
    const rows = new Set(PAGE_APPROVALS.map((r) => r.pageId));
    for (const id of before) expect(rows.has(id), id).toBe(true);
    for (const r of PAGE_APPROVALS) if (!before.includes(r.pageId)) expect(r.source, r.pageId).toBe("cms");
  });
});
