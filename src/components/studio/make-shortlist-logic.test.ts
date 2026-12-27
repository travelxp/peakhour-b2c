import { describe, expect, it, vi } from "vitest";
import type { PostIdea, LibraryItem } from "@/lib/api/creative";
import type { ShortlistItem } from "@/lib/api/creative-studio";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "https://api.example" }));

const { studioGateState } = await import("./studio-gate");
const { ideaTitle, madeForIdea, ideaDay, planMadeLine, planChannels } = await import("./make-page");
const { shortlistRows, waitingCount } = await import("./shortlist-page");

const idea = (over: Partial<PostIdea> = {}): PostIdea => ({
  id: "i1",
  kind: "festival",
  reason: "Diwali is coming",
  productIds: ["p1", "p2"],
  products: [{ id: "p1", title: "Cardamom 200 g" }],
  format: "feed",
  facts: {},
  expiresAt: "2026-12-30T00:00:00.000Z",
  ...over,
});
const made = (id: string, productIds: string[], updatedAt: string): LibraryItem => ({ id, productIds, updatedAt }) as LibraryItem;
const row = (previewId: string, creativeId: string, over: Partial<ShortlistItem> = {}): ShortlistItem => ({
  creativeId,
  previewId,
  state: "shortlisted",
  headline: previewId,
  productTitle: null,
  thumbUrl: null,
  likedAt: null,
  lapsed: false,
  waitingLong: false,
  ...over,
});

describe("the Studio route guard", () => {
  it("waits while entitlements load, opens with the feature and locks without it", () => {
    expect(studioGateState({ allowed: false, loading: true })).toBe("loading");
    expect(studioGateState({ allowed: true, loading: false })).toBe("open");
    expect(studioGateState({ allowed: false, loading: false })).toBe("locked");
  });
});

describe("Make ideas", () => {
  it("titles an idea by its first product, else by its kind", () => {
    expect(ideaTitle(idea())).toBe("Cardamom 200 g");
    expect(ideaTitle(idea({ products: [] }))).not.toBe("");
  });
  it("lists finals made from any of the idea's products, newest first", () => {
    const rows = madeForIdea(idea(), [made("a", ["p9"], "2026-11-01"), made("b", ["p2"], "2026-11-02"), made("c", ["p1"], "2026-11-05")]);
    expect(rows.map((r) => r.id)).toEqual(["c", "b"]);
  });
});

describe("Shortlist rows", () => {
  it("keeps the previews of one post together, in the api's order", () => {
    const rows = shortlistRows([row("a", "c1"), row("b", "c2"), row("c", "c1")]);
    expect(rows.map((r) => r.item.previewId)).toEqual(["a", "c", "b"]);
    expect(rows.map((r) => r.first)).toEqual([true, false, true]);
    expect(rows.map((r) => r.siblings)).toEqual([2, 2, 1]);
  });
  it("counts only previews that can be made final", () => {
    expect(waitingCount([row("a", "c1"), row("b", "c1", { lapsed: true }), row("w", "c2", { kind: "words" })])).toBe(1);
  });
});

describe("Content Plan ideas in Make", () => {
  it("says what Studio has made for an idea, in the words of the page", () => {
    expect(planMadeLine({ plans: 0, keptPreviews: 0, hasFinal: false })).toBe("Nothing made yet");
    expect(planMadeLine({ plans: 1, keptPreviews: 0, hasFinal: false })).toBe("Plan started");
    expect(planMadeLine({ plans: 1, keptPreviews: 1, hasFinal: false })).toBe("1 preview kept");
    expect(planMadeLine({ plans: 2, keptPreviews: 3, hasFinal: false })).toBe("3 previews kept");
    expect(planMadeLine({ plans: 2, keptPreviews: 3, hasFinal: true })).toBe("Final made");
  });
  it("shows the day an idea is for, and nothing when it has none or the date is unreadable", () => {
    expect(ideaDay("2026-12-12T00:00:00.000Z")).toMatch(/12/);
    expect(ideaDay(null)).toBe("");
    expect(ideaDay("not a date")).toBe("");
  });
  it("names the channels by their plain names", () => {
    expect(planChannels(["instagram", "linkedin"])).toBe("Instagram, LinkedIn");
    expect(planChannels([])).toBe("");
  });
});
