import { describe, expect, it } from "vitest";
import { REQUEST_GROUP_ORDER, requestGroupLabel, requestGroupOf, requestRowStatus, requestWho } from "@/lib/presence-console";
import { preparedWords, saveWords } from "@/lib/presence-extras";
import { fixTitleWithPoints } from "@/lib/presence-score";
import { heldValue, holidayApprovedWords, putBackWords, sentState, sentWords } from "@/lib/presence-edit";
import { batchSummary, outcomeOf } from "@/lib/presence-photos";

describe("the Save button says what Save does, by role", () => {
  it("an owner or admin sends; an editor asks for approval; an unread role asks for approval", () => {
    expect(saveWords({ approve: true }, "Google")).toBe("Save and send to Google · free");
    expect(saveWords({ approve: false }, "Google")).toBe("Send for approval · free");
    expect(saveWords(null, "Google")).toBe("Send for approval · free");
    expect(saveWords(undefined, "Google")).toBe("Send for approval · free");
  });
  it("what follows a sent change never says it is waiting for approval", () => {
    expect(preparedWords({ approve: true }, "Google", true, true)).toBe(sentWords("Google"));
    expect(preparedWords({ approve: true }, "Google", true)).toContain("approve it");
  });
  it("a photo answer says whether Save already sent it", () => {
    const row = (status: string) => ({ id: "c1", status }) as never;
    expect(outcomeOf({ items: [row("submitted")], notChecked: [] })).toMatchObject({ kind: "prepared", sent: true });
    expect(outcomeOf({ items: [row("validated")], notChecked: [] })).toMatchObject({ kind: "prepared", sent: false });
  });
});

describe("the request groups", () => {
  const st = { stage: "sent", next: { kind: "none" } } as never;
  it("use the api's own group, and the five labels name the network only where it acts", () => {
    expect(requestGroupOf({ group: "not_sent" }, st)).toBe("not_sent");
    expect(requestGroupLabel("with_network", "Google")).toBe("With Google");
    expect(requestGroupLabel("network_changed", "Google")).toBe("Google changed something");
    expect(requestGroupLabel("needs_you", "Google")).toBe("Needs you");
  });
  it("an older api with no group falls back to the old chip", () => {
    expect(requestGroupOf({}, st)).toBe("with_network");
    expect(requestGroupOf({}, { stage: "live", next: { kind: "none" } } as never)).toBe("live");
  });
  it("a sent change the network has not confirmed reads 'With Google · checking'", () => {
    expect(requestRowStatus("with_network", { status: "submitted" }, "Google")).toBe("With Google · checking");
    expect(requestRowStatus("with_network", { status: "applying" }, "Google")).toBe("With Google");
    expect(requestRowStatus("live", { status: "live" }, "Google")).toBe("Live");
  });
  it("says who prepared it and who approved it", () => {
    expect(requestWho({ preparedBy: "peakhour", approvedBy: { kind: "system", at: null } })).toBe("Prepared by Peakhour · sent by itself, as you chose");
    expect(requestWho({ preparedBy: "assistant", approvedBy: null })).toBe("Prepared by Ask Peakhour");
    expect(requestWho({})).toBe("");
  });
});

describe("Worth doing first", () => {
  it("a fix with a change already waiting keeps its points and says it is waiting on you", () => {
    expect(fixTitleWithPoints({ title: "Add a description", points: 4, waiting: true })).toContain("waiting on you");
    expect(fixTitleWithPoints({ title: "Add a description", points: 4, waiting: true })).toContain("+4");
    expect(fixTitleWithPoints({ title: "Add a description", points: 4 })).not.toContain("waiting");
  });
});

describe("review round 1", () => {
  it("(6) a value held for the second press is dropped once the form has changed", () => {
    const held = { value: { name: "Old" }, sig: "a" };
    expect(heldValue(held, "a")).toEqual({ name: "Old" });
    expect(heldValue(held, "b")).toBeUndefined();
    expect(heldValue(undefined, "a")).toBeUndefined();
  });

  it("(5) a photo Save that already sent is counted as sent and never as waiting for approval", () => {
    const row = (status: string, held?: unknown) => ({ id: "c1", status, ...(held ? { held } : {}) }) as never;
    const sent = outcomeOf({ items: [row("approved")], notChecked: [] });
    expect(sent).toMatchObject({ kind: "prepared", sent: true, held: false });
    const batch = { prepared: [], failed: [], notChecked: [], sent: 2, held: 0 };
    const words = batchSummary(batch, new Set(), { approve: true }, "Google")!;
    expect(words).toContain("2 photos were saved and sent to Google");
    expect(words).not.toContain("approve");
  });

  it("(5, 8) a held photo or change says Saved, and that it is sent once sending is switched on", () => {
    const held = outcomeOf({ items: [{ id: "c1", status: "approved", held: { reason: "off" } } as never], notChecked: [] });
    expect(held).toMatchObject({ kind: "prepared", sent: true, held: true });
    expect(batchSummary({ prepared: [], failed: [], notChecked: [], sent: 1, held: 1 }, new Set(), { approve: true }, "Google")).toBe("1 photo is saved. It is sent as soon as sending to Google is switched on.");
    expect(sentWords("Google", true)).toBe("Saved. It is sent as soon as sending to Google is switched on.");
    expect(sentWords("Google", true)).not.toContain("sent to Google.");
    expect(preparedWords({ approve: true }, "Google", true, true, true)).toBe(sentWords("Google", true));
    expect(sentState([{ status: "approved", held: { reason: "off" } }])).toEqual({ sent: true, held: true });
    expect(sentState([{ status: "live", held: null }, { status: "approved", held: null }])).toEqual({ sent: true, held: false });
    expect(sentState([{ status: "validated", held: null }])).toEqual({ sent: false, held: false });
  });

  it("(superseded) a request group of not_sent for a replaced change reads in its own words", () => {
    expect(requestGroupOf({ group: "not_sent" }, { stage: "live", next: { kind: "none" } } as never)).toBe("not_sent");
  });
});

describe("review round 2", () => {
  it("(1) Put mine back says it was sent for an owner or admin, and keeps the approval wording for an editor", () => {
    expect(putBackWords([{ status: "approved", held: null }], "Google")).toBe(sentWords("Google"));
    expect(putBackWords([{ status: "approved", held: { reason: "off" } }], "Google")).toBe(sentWords("Google", true));
    expect(putBackWords([{ status: "validated", held: null }], "Google")).toContain("then approve it");
    expect(putBackWords([], "Google")).toContain("then approve it");
  });

  it("(2) approving a holiday set words held places as saved, not sent", () => {
    expect(holidayApprovedWords([{ ok: true, held: true }, { ok: true, held: true }], "Google")).toBe("Saved for 2 places. They are sent as soon as sending to Google is switched on.");
    const mixed = holidayApprovedWords([{ ok: true, held: false }, { ok: true, held: true }, { ok: false, message: "Expired." }], "Google");
    expect(mixed).toContain("Sent to 1 place.");
    expect(mixed).toContain("Saved for 1 place. It is sent as soon as");
    expect(mixed).toContain("1 did not go: Expired.");
    expect(holidayApprovedWords([{ ok: true }], "Google")).toContain("Sent to 1 place");
  });

  it("(nit) a replaced change has its own label, no chip, and is not filed as Not sent or Live", () => {
    expect(requestGroupOf({ group: "replaced" }, { stage: "live", next: { kind: "none" } } as never)).toBe("replaced");
    expect(requestGroupLabel("replaced", "Google")).toBe("Replaced by a newer change");
    expect(REQUEST_GROUP_ORDER).not.toContain("replaced");
  });

  it("(4) a row that was approved in the same call is prepared and sent even if a stale not-checked entry names it", () => {
    const out = outcomeOf({ items: [{ id: "c1", status: "approved" } as never], notChecked: [{ id: "c1", message: "stale" }] });
    expect(out).toMatchObject({ kind: "prepared", sent: true });
    expect(outcomeOf({ items: [{ id: "c1", status: "validated" } as never], notChecked: [{ id: "c1", message: "x" }] })).toMatchObject({ kind: "not_checked" });
  });

  it("(r3 nits) a blocked or not-sent put-back says why; an empty approval has a sentence", () => {
    expect(putBackWords([{ status: "blocked", held: null, reason: { code: "x", message: "Too long." } }], "Google")).toBe("This was not sent to Google: Too long.");
    expect(putBackWords([{ status: "validated", held: null, group: "not_sent", groupReason: "Refused." }], "Google")).toBe("This was not sent to Google: Refused.");
    expect(holidayApprovedWords([], "Google")).toBe("Nothing was approved.");
    expect(holidayApprovedWords([{ ok: true, held: true }], "Google")).toContain("sending to Google is switched on");
  });
});
