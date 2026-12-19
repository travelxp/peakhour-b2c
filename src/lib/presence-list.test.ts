import { describe, expect, it } from "vitest";
import { requestGroupLabel, requestGroupOf, requestRowStatus, requestWho } from "@/lib/presence-console";
import { preparedWords, saveWords } from "@/lib/presence-extras";
import { fixTitleWithPoints } from "@/lib/presence-score";
import { sentWords } from "@/lib/presence-edit";
import { outcomeOf } from "@/lib/presence-photos";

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
