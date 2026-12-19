import { describe, expect, it } from "vitest";
import { cleanToken, judgemePaths, judgemeProblemSentence, judgemeStatusLine } from "./commerce-judgeme";

describe("commerce-judgeme", () => {
  it("names the api and the generic integrations routes", () => {
    expect(judgemePaths).toEqual({ state: "/v1/commerce/reviews/judgeme", connect: "/v1/integrations/judgeme/connect", disconnect: "/v1/integrations/judgeme" });
  });
  it("says each problem in a sentence and nothing when there is none", () => {
    expect(judgemeProblemSentence(null)).toBeNull();
    expect(judgemeProblemSentence("token_rejected")).toMatch(/turned down the token/);
    expect(judgemeProblemSentence("not_found")).toMatch(/does not know this shop/);
    expect(judgemeProblemSentence("no_store")).toMatch(/None of your stores/);
    expect(judgemeProblemSentence("rate_limited", "4:10 pm")).toMatch(/resumes around 4:10 pm/);
    expect(judgemeProblemSentence("rate_limited")).toMatch(/in a little while/);
    expect(judgemeProblemSentence("error")).toMatch(/every hour/);
  });
  it("tells a first read, a read in progress and a healthy one apart", () => {
    expect(judgemeStatusLine({ lastSyncAt: null, reading: false })).toMatch(/first read runs within the hour/);
    expect(judgemeStatusLine({ lastSyncAt: "2026-12-19T10:00:00Z", reading: true })).toMatch(/older reviews/);
    expect(judgemeStatusLine({ lastSyncAt: "2026-12-19T10:00:00Z", reading: false }, "10 am")).toMatch(/last read 10 am/);
  });
  it("takes a token only when it looks like one", () => {
    expect(cleanToken("  abcdefgh12345678 ")).toBe("abcdefgh12345678");
    expect(cleanToken("")).toBeNull();
    expect(cleanToken("short")).toBeNull();
    expect(cleanToken("two words here")).toBeNull();
  });
});
