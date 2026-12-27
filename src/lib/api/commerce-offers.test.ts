import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  codeOffReason, codeStateWords, dayIn, durationWords, ideaCostWords, ideaPeaks, isEndedOffer, listWords, offerActionFailure, offerApproveFailure,
  ideasAnswerNotice, ideasFailureNotice, parseTab, skipHeadline, skipNotice, validOwnCode, WHY_CODE_OFF_STAGE, WHY_CODE_OFF_STORE, OWNER_OR_ADMIN,
} from "./commerce-offers";

const fmt = (n: number) => String(n);

describe("skipNotice: one reason, one fixing link", () => {
  it.each([
    ["peaks_low", "Add Peaks", "/dashboard/peaks"],
    ["engine_off", "Open the switch", "/dashboard/commerce/offers#offers-engine"],
    ["no_plan", "Open Billing", "/dashboard/settings/billing"],
  ])("%s links to %s", (reason, label, href) => {
    expect(skipNotice(reason).link).toEqual({ label, href });
  });
  it("a failed check and an unknown reason have no link and never promise a fix", () => {
    expect(skipNotice("unavailable").link).toBeNull();
    expect(skipNotice("something_new").link).toBeNull();
    expect(skipNotice("something_new").text).toContain("Nothing was charged");
  });
});

describe("cost words never invent a price", () => {
  it("null is not recorded, never free or zero", () => {
    expect(ideaCostWords({ peaksCharged: null, peaksUnits: null }, fmt)).toBe("Cost not recorded");
    expect(ideaPeaks({ peaksCharged: null, peaksUnits: 1 })).toBeNull();
  });
  it("a recorded zero says nothing was charged, not free", () => {
    expect(ideaCostWords({ peaksCharged: 0, peaksUnits: 1 }, fmt)).toBe("No Peaks charged");
  });
  it("shares a set's charge between its ideas", () => {
    expect(ideaPeaks({ peaksCharged: 10, peaksUnits: 4 })).toBe(2.5);
    expect(ideaCostWords({ peaksCharged: 1, peaksUnits: 1 }, fmt)).toBe("1 Peak");
    expect(ideaCostWords({ peaksCharged: 10, peaksUnits: null }, fmt)).toBe("10 Peaks");
  });
});

describe("codes are greyed with their reason", () => {
  it("store that cannot code, then writing held, then available", () => {
    expect(codeOffReason({ canCode: false }, "on")).toBe(WHY_CODE_OFF_STORE);
    expect(codeOffReason({ canCode: true }, "stage")).toBe(WHY_CODE_OFF_STAGE);
    expect(codeOffReason({ canCode: true }, "on")).toBeNull();
  });
  it("validates a typed code like the api", () => {
    expect(validOwnCode("WA15")).toBe(true);
    expect(validOwnCode("wa15")).toBe(false);
    expect(validOwnCode("ABC")).toBe(false);
  });
});

describe("small words", () => {
  it("duration, lists, tabs, states", () => {
    expect(durationWords(168)).toBe("7 days");
    expect(durationWords(24)).toBe("1 day");
    expect(durationWords(36)).toBe("36 hours");
    expect(durationWords(null)).toBeNull();
    expect(listWords(["A", "B", "C"])).toBe("A, B and C");
    expect(parseTab("nope")).toBe("waiting");
    expect(parseTab("ended")).toBe("ended");
    expect(isEndedOffer({ state: "stopped" })).toBe(true);
    expect(isEndedOffer({ state: "live" })).toBe(false);
    expect(codeStateWords({ state: "active" })).toBeNull();
    expect(codeStateWords({ state: "ended", endedReason: "offer_stopped" })).toBe("ended: offer stopped");
  });
  it("headline says today only on the business's own day", () => {
    const now = new Date("2026-12-10T23:30:00Z");
    expect(dayIn(now, "Asia/Kolkata")).toBe("2026-12-11");
    expect(skipHeadline("2026-12-11", now, "Asia/Kolkata", (d) => d)).toBe("Today's offer ideas were paused.");
    expect(skipHeadline("2026-12-10", now, "Asia/Kolkata", (d) => d)).toBe("Offer ideas for 2026-12-10 were paused.");
  });
});

describe("refusals in plain words", () => {
  it("approve: the api's sentence for a withdrawn idea", () => {
    expect(offerApproveFailure(new ApiError("WITHDRAWN", "A reviewer withdrew this idea.", 409))).toBe("A reviewer withdrew this idea.");
    expect(offerApproveFailure(new ApiError("NOT_AUTHORISED", "x", 403))).toContain("owner or admin");
  });
  it.each([
    [403, "NOT_AUTHORISED", OWNER_OR_ADMIN],
    [401, "UNAUTHORIZED", "You have been signed out. Sign in again, then try once more."],
  ])("stop %s", (status, code, text) => {
    expect(offerActionFailure(new ApiError(code, "m", status), "stop")).toBe(text);
  });
  it("409 and 422 show the api's sentence; 503 and 404 are plain", () => {
    expect(offerActionFailure(new ApiError("CONFLICT", "That code is already used in your store.", 409), "add")).toBe("That code is already used in your store.");
    expect(offerActionFailure(new ApiError("BAD_REQUEST", "Pick another code.", 422), "add")).toBe("Pick another code.");
    expect(offerActionFailure(new ApiError("X", "m", 503), "stop")).toContain("could not be reached");
    expect(offerActionFailure(new ApiError("NOT_FOUND", "m", 404), "stop")).toContain("not found");
    expect(offerActionFailure(new Error("net"), "stop")).toContain("Try again");
  });
});

describe("Get campaign ideas: every typed answer in plain words", () => {
  it("a set that was written says how many; nothing found uses the api's sentence and charges nothing", () => {
    expect(ideasAnswerNotice({ created: 2 }).text).toContain("2 campaign ideas written");
    expect(ideasAnswerNotice({ created: 1 }).text).toContain("1 campaign idea written");
    expect(ideasAnswerNotice({ created: 0, message: "Everything is already waiting." })).toMatchObject({ tone: "info", text: "Everything is already waiting." });
    expect(ideasAnswerNotice({ created: 0 }).text).toContain("Nothing was charged");
  });
  it.each([
    ["PEAKS_LOW", 402, "Add Peaks", "/dashboard/peaks"],
    ["CREDITS_EXHAUSTED", 429, "Add Peaks", "/dashboard/peaks"],
    ["NO_PLAN", 402, "Open Billing", "/dashboard/settings/billing"],
    ["ENGINE_OFF", 409, "Open the switch", "/dashboard/commerce/offers#offers-engine"],
  ])("%s has its one fixing link", (code, status, label, href) => {
    expect(ideasFailureNotice(new ApiError(code, "", status)).link).toEqual({ label, href });
  });
  it.each([["NO_PRICE", 409], ["CHECK_FAILED", 503], ["ALREADY_RUNNING", 409], ["FAILED", 502], ["NOT_READY", 409]])("%s has no link", (code, status) => {
    const n = ideasFailureNotice(new ApiError(code, "", status));
    expect(n.link).toBeNull();
    expect(n.text.length).toBeGreaterThan(10);
  });
  it("already running is information, not a problem; a viewer and a signed-out user are told plainly", () => {
    expect(ideasFailureNotice(new ApiError("ALREADY_RUNNING", "", 409)).tone).toBe("info");
    expect(ideasFailureNotice(new ApiError("FORBIDDEN", "", 403)).text).toContain("editor");
    expect(ideasFailureNotice(new ApiError("UNAUTHORIZED", "", 401)).text).toContain("signed out");
    expect(ideasFailureNotice(new Error("net")).text).toContain("Try again");
  });
});
