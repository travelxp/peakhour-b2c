import { describe, expect, it } from "vitest";
import type { EngagerScore, EngagersResponse } from "@/lib/api/linkedin-content";
import { companiesFromEngagers, kindsLine, leadOfCompany, peopleNotGrouped } from "./companies";

const e = (over: Omit<Partial<EngagerScore>, "signals"> & { signals?: Partial<EngagerScore["signals"]> }): EngagerScore => ({
  actorUrn: "urn:li:organization:1",
  actorType: "org",
  score: 1,
  tier: "rules",
  breakdown: { frequency: 0, recency: 0, reactions: 0 },
  ...over,
  signals: { commentCount: 0, topLevelCount: 0, totalReactions: 0, daysSinceLastComment: 1, lastCommentedAt: "", firstCommentedAt: "", lastCommentText: "", lastParentPostUrn: "", lastCommentUrn: "", lastParentPostAuthorUrn: "", ...over.signals },
});
const res = (engagers: EngagerScore[]): EngagersResponse => ({ engagers, totalComments: 0, distinctActors: engagers.length, lookbackDays: 28 });

describe("companies from engagers", () => {
  it("keeps company Pages only, busiest first, and never guesses a person's employer", () => {
    const data = res([
      e({ actorUrn: "p", actorType: "person" }),
      e({ actorUrn: "a", actorProfile: { actorUrn: "a", displayName: "Hive & Desk" }, signals: { commentCount: 1, totalReactions: 2 } }),
      e({ actorUrn: "b", signals: { commentCount: 3, totalReactions: 4, repostCount: 1 } }),
    ]);
    const rows = companiesFromEngagers(data);
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(rows[0]!.name).toBe("A company Page");
    expect(rows[0]!.engagements).toBe(8);
    expect(peopleNotGrouped(data)).toBe(1);
  });
  it("an absent read is no rows, not an error", () => expect(companiesFromEngagers(undefined)).toEqual([]));
  it("says what they did in words, and says so when nothing was counted", () => {
    expect(kindsLine({ comments: 1, reactions: 7, reposts: null, mentions: 0 })).toBe("7 reactions · 1 comment");
    expect(kindsLine({ comments: 0, reactions: 0, reposts: null, mentions: null })).toBe("No engagement counted");
  });
});

describe("which company Pages are already leads", () => {
  const groups = [{ name: "Hotel Malabar Group" }, { name: "Infopark Kochi HR" }];
  it("matches by name, ignoring case and punctuation", () => {
    expect(leadOfCompany({ name: "hotel-malabar GROUP" }, groups)).toBe(groups[0]);
    expect(leadOfCompany({ name: "Hive & Desk" }, groups)).toBeNull();
  });
  it("never matches an empty name, and reads nothing while the leads are unread", () => {
    expect(leadOfCompany({ name: "!!!" }, [{ name: "???" }])).toBeNull();
    expect(leadOfCompany({ name: "Hotel Malabar Group" }, undefined)).toBeNull();
  });
});
