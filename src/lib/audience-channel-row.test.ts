import { describe, expect, it } from "vitest";
import type { AudienceChannel, AudienceResolutionResponse } from "@/lib/api/audiences";
import { channelRowView, lostWords, REACH_CHANNELS } from "@/lib/audience-channel-row";

const known = (over: Partial<AudienceChannel> = {}): AudienceChannel => ({ platform: "linkedin", stale: false, rematerialisable: true, reachSupported: true, reachValue: 48000, belowFloor: false, droppedAttributes: 0, resolvedAt: "2026-12-01T09:00:00Z", ...over });
const answer = (over: Record<string, unknown> = {}): AudienceResolutionResponse =>
  ({ platform: "linkedin", available: true, from: "resolved", stale: false, rematerialisable: true, resolution: { resolvedAt: "2026-12-01T09:00:00Z", reach: { supported: true, value: 48000 }, basis: [{ attribute: "job_function", values: ["HR"] }, { attribute: "company_size", values: ["50+"] }, { attribute: "geo", values: ["Kochi"] }] }, gaps: [], ...over }) as AudienceResolutionResponse;
const view = (platform: string, k: AudienceChannel | undefined, asking: Parameters<typeof channelRowView>[0]["asking"], canCheck = true) => channelRowView({ platform, known: k, asking, canCheck });

describe("the four channels the design lists, by the apps' names", () => {
  it("is LinkedIn, Instagram and Facebook, Google, X", () => {
    expect([...REACH_CHANNELS]).toEqual(["linkedin", "meta", "google_ads", "x"]);
    expect(view("meta", undefined, { state: "idle" }).title).toBe("Instagram and Facebook · not checked");
    expect(view("google_ads", undefined, { state: "idle" }).title).toBe("Google · not checked");
  });
});

describe("a channel nobody has asked", () => {
  it("says not checked, offers Check, and is no verdict", () => {
    const v = view("x", undefined, { state: "idle" });
    expect(v).toMatchObject({ title: "X · not checked", fit: null, action: "check" });
    expect(v.detail).toContain("Find out how many of them X can reach");
  });
  it("a viewer is given the words and no button", () => {
    expect(view("x", undefined, { state: "idle" }, false).action).toBeNull();
    expect(view("linkedin", known(), { state: "idle" }, false).action).toBeNull();
  });
});

describe("what the library already knows", () => {
  it("a counted size with nothing lost is a good fit, checked again with Check again", () => {
    const v = view("linkedin", known(), { state: "idle" });
    expect(v).toMatchObject({ title: "LinkedIn · 48,000 people", fit: { label: "Good fit", tone: "ok" }, action: "check_again" });
    expect(v.detail).toMatch(/checked \d+ Dec/);
  });
  it("a size under the floor is Too few, never 0 people", () => {
    const v = view("linkedin", known({ belowFloor: true, reachSupported: false, reachValue: undefined }), { state: "idle" });
    expect(v.title).toBe("LinkedIn · too few to count");
    expect(v.fit).toEqual({ label: "Too few", tone: "high" });
    expect(v.title).not.toMatch(/\b0 people/);
  });
  it("no size and something lost is Too loose; no size and nothing lost is no verdict", () => {
    expect(view("google_ads", known({ platform: "google_ads", reachSupported: false, reachValue: undefined, droppedAttributes: 2 }), { state: "idle" }).fit).toEqual({ label: "Too loose", tone: "high" });
    expect(view("google_ads", known({ platform: "google_ads", reachSupported: false, reachValue: undefined, droppedAttributes: 0 }), { state: "idle" }).fit).toBeNull();
  });
  it("a size with something lost is Looser than asked: the channel reaches more than the audience says", () => {
    expect(view("linkedin", known({ droppedAttributes: 1 }), { state: "idle" }).fit).toEqual({ label: "Looser than asked", tone: "med" });
  });
});

describe("asking", () => {
  it("shows Asking X… on that row only, with the last size kept and no button", () => {
    const v = view("linkedin", known(), { state: "pending" });
    expect(v.detail).toBe("Asking LinkedIn…");
    expect(v.title).toBe("LinkedIn · 48,000 people");
    expect(v.action).toBeNull();
  });
  it("an answer names what matched and what the channel could not match", () => {
    const v = view("google_ads", undefined, { state: "answer", data: answer({ resolution: { resolvedAt: "2026-12-01T09:00:00Z", reach: { supported: false }, basis: [{ attribute: "geo", values: ["Kochi"] }] }, gaps: [{ attribute: "job_function", variant: "current", unsupported: true, values: [] }, { attribute: "company_size", variant: "any", unsupported: true, values: [] }] }) });
    expect(v.title).toBe("Google · no size given");
    expect(v.detail).toContain("Matches on location");
    expect(v.detail).toContain("Google couldn't match job function or company size");
    expect(v.fit?.label).toBe("Too loose");
    expect(v.lost).toEqual(["job function", "company size"]);
  });
  it("a refresh that failed says the old answer is what is shown", () => {
    const v = view("linkedin", known(), { state: "answer", data: answer({ refreshFailed: { code: "PROVIDER_FAILED", message: "x" } }) });
    expect(v.detail).toContain("couldn't ask LinkedIn again, so this is what we had");
  });
});

describe("the other answers a channel can give", () => {
  it("not connected offers Connect", () => {
    expect(view("x", undefined, { state: "answer", data: { platform: "x", available: false, code: "NOT_CONNECTED", message: "m", gaps: [] } })).toMatchObject({ title: "X · not connected", action: "connect" });
  });
  it("sign in again keeps the last answer and dates it", () => {
    const v = view("google_ads", known({ platform: "google_ads" }), { state: "answer", data: { platform: "google_ads", available: false, code: "NEEDS_REAUTH", message: "m", gaps: [] } });
    expect(v.action).toBe("reconnect");
    expect(v.title).toBe("Google · 48,000 people");
    expect(v.detail).toMatch(/may be out of date/);
  });
  it("busy offers Try again (see review below)", () => {
    const v = view("linkedin", known(), { state: "error", code: "RATE_LIMITED" });
    expect(v).toMatchObject({ title: "LinkedIn · busy", action: "try_again" });
  });
  it("no answer keeps the last answer and offers Try again; with none it says nothing was changed", () => {
    expect(view("meta", known({ platform: "meta" }), { state: "error" })).toMatchObject({ action: "try_again", detail: "No answer just now. The last answer still shows." });
    expect(view("meta", undefined, { state: "error" }).detail).toContain("Nothing was changed");
  });
  it("a refusal that is the answer is shown as the answer, with no button", () => {
    const v = view("x", undefined, { state: "answer", data: { platform: "x", available: false, code: "NO_GEOGRAPHY", message: "This kind of audience has no match on X", gaps: [] } });
    expect(v).toMatchObject({ title: "X · can't be checked here", action: null });
    expect(v.detail).toBe("This kind of audience has no match on X");
  });
  it("an audience read off a campaign cannot be re-asked", () => {
    expect(view("linkedin", known(), { state: "idle" }, false).action).toBeNull();
  });
});

describe("lostWords", () => {
  it("each thing once, in the merchant's words", () => {
    expect(lostWords([{ attribute: "company_size" }, { attribute: "company_size" }, { attribute: "job_title" }])).toEqual(["company size", "job title"]);
  });
});

describe("review: a failure always leaves the person a way forward", () => {
  it("RATE_LIMITED offers Try again", () => {
    expect(view("linkedin", known(), { state: "error", code: "RATE_LIMITED" }).action).toBe("try_again");
  });
  it("a refresh that failed because the channel is not connected offers Connect, and for sign-in offers Reconnect", () => {
    expect(view("linkedin", known(), { state: "answer", data: answer({ refreshFailed: { code: "NOT_CONNECTED", message: "x" } }) }).action).toBe("connect");
    expect(view("linkedin", known(), { state: "answer", data: answer({ refreshFailed: { code: "NEEDS_REAUTH", message: "x" } }) }).action).toBe("reconnect");
  });
});

describe("review round 2: value-level gaps are not 'looser than asked'", () => {
  it("a value the channel could not bind is described by name and reason, and the fit stays Good", () => {
    const v = view("linkedin", known(), { state: "answer", data: answer({ gaps: [{ attribute: "job_title", variant: "current", unsupported: false, values: [{ value: "Head of travel", reason: "no exact match" }] }] }) });
    expect(v.fit).toEqual({ label: "Good fit", tone: "ok" });
    expect(v.detail).toContain("“Head of travel” (no exact match)");
    expect(v.lost).toEqual([]);
  });
  it("an attribute the channel cannot say at all still makes it looser than asked", () => {
    const v = view("linkedin", known(), { state: "answer", data: answer({ gaps: [{ attribute: "seniority", variant: "current", unsupported: true, values: [] }] }) });
    expect(v.fit).toEqual({ label: "Looser than asked", tone: "med" });
  });
});
