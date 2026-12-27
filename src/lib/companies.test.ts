import { describe, expect, it } from "vitest";
import type { EngagerScore, EngagersResponse } from "@/lib/api/linkedin-content";
import { companiesFromEngagers, kindsLine, leadOfCompany, peopleEngagements, peopleNotGrouped } from "./companies";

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
  it("counts the engagements of people whose company is not read (not the people)", () => {
    const data = res([
      e({ actorUrn: "p1", actorType: "person", signals: { commentCount: 2, totalReactions: 3, repostCount: 1 } }),
      e({ actorUrn: "p2", actorType: "person", signals: { commentCount: 0, totalReactions: 4 } }),
      e({ actorUrn: "o", signals: { commentCount: 9, totalReactions: 9 } }),
    ]);
    expect(peopleEngagements(data)).toBe(10);
    expect(peopleEngagements(undefined)).toBe(0);
  });
  it("an absent read is no rows, not an error", () => expect(companiesFromEngagers(undefined)).toEqual([]));
  it("says what they did in words, and says so when nothing was counted", () => {
    expect(kindsLine({ comments: 1, reactions: 7, reposts: null, mentions: 0 })).toBe("7 reactions · 1 comment");
    expect(kindsLine({ comments: 0, reactions: 0, reposts: null, mentions: null })).toBe("No engagement counted");
  });
});

describe("which company Pages are already leads", () => {
  const groups = [{ key: "hotel malabar", name: "Hotel Malabar Group" }, { key: "infopark kochi hr", name: "Infopark Kochi HR" }, { key: "hive and desk", name: "Hive & Desk Pvt Ltd" }, { key: "acme.com", name: "Acme" }];
  it("matches on the api's key: case, punctuation, \"&\" and a legal suffix do not split one company", () => {
    expect(leadOfCompany({ name: "Hotel Malabar Resorts" }, groups)).toBeNull(); // a different company
    expect(leadOfCompany({ name: "Hotel Malabar" }, groups)).toBe(groups[0]);
    expect(leadOfCompany({ name: "Hive & Desk Ltd." }, groups)).toBe(groups[2]);
    expect(leadOfCompany({ name: "HIVE and DESK" }, groups)).toBe(groups[2]);
  });
  it("★fd6: a group keyed by its website (the api keys by domain when it has one) is matched by its name, and by the row's own domain", () => {
    expect(leadOfCompany({ name: "Acme" }, groups)).toBe(groups[3]);
    expect(leadOfCompany({ name: "ACME Pvt Ltd" }, groups)).toBe(groups[3]);
    expect(leadOfCompany({ name: "Something else", domain: "https://www.Acme.com/about" }, groups)).toBe(groups[3]);
    expect(leadOfCompany({ name: "Something else", domain: "other.com" }, groups)).toBeNull();
    // a domain-keyed group that also carries a separate domain field
    expect(leadOfCompany({ name: "Zed", domain: "zed.io" }, [{ key: "zed.io", name: "Zed Labs", domain: "zed.io" }])).not.toBeNull();
  });
  it("never matches an empty name, and reads nothing while the leads are unread", () => {
    expect(leadOfCompany({ name: "!!!" }, [{ key: "" }])).toBeNull();
    expect(leadOfCompany({ name: "Hotel Malabar" }, undefined)).toBeNull();
  });
});
