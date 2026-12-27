import { describe, it, expect } from "vitest";
import { autoSaveValue, saveConflictMessage } from "./autosave-value";

describe("autoSaveValue: only what the person changed is auto-saved", () => {
  it("opening a draft, or a body that just arrived from the server, sends nothing", () => {
    expect(autoSaveValue({ html: "<p>a</p>", lastSyncedHtml: "<p>a</p>", finalized: false })).toBeNull();
  });
  it("a changed body is sent", () => {
    expect(autoSaveValue({ html: "<p>b</p>", lastSyncedHtml: "<p>a</p>", finalized: false })).toBe("<p>b</p>");
  });
  it("a finalized body is never auto-saved", () => {
    expect(autoSaveValue({ html: "<p>b</p>", lastSyncedHtml: "<p>a</p>", finalized: true })).toBeNull();
  });
});

describe("saveConflictMessage", () => {
  it("returns the api's sentence for a 409 and nothing for other failures", () => {
    expect(saveConflictMessage({ status: 409, message: "This changed while you were editing. Reload." })).toBe("This changed while you were editing. Reload.");
    expect(saveConflictMessage({ status: 500, message: "x" })).toBeNull();
    expect(saveConflictMessage(new Error("x"))).toBeNull();
    expect(saveConflictMessage(null)).toBeNull();
  });
});
