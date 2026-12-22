import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { offersDeleteContact, showsWindowBadge, deleteCopy } from "./inbox-customer";

/** RV-C: Messenger and Instagram threads offer deleting the customer's data and show the 24-hour window badge. */
describe("DM threads: delete and window badge", () => {
  it.each(["messenger", "instagram", "whatsapp"])("%s offers delete to an admin once loaded", (channel) => {
    expect(offersDeleteContact({ channel, loaded: true, role: "admin" })).toBe(true);
    expect(offersDeleteContact({ channel, loaded: false, role: "admin" })).toBe(false);
    expect(offersDeleteContact({ channel, loaded: true, role: "viewer" })).toBe(false);
  });
  it("never offers delete on a storefront test chat or on X", () => {
    expect(offersDeleteContact({ channel: "storefront", loaded: true, storefrontTest: true, role: "admin" })).toBe(false);
    expect(offersDeleteContact({ channel: "storefront", loaded: true, role: "admin" })).toBe(true);
    expect(offersDeleteContact({ channel: "x", loaded: true, role: "admin" })).toBe(false);
  });
  it("shows the window badge on Messenger and Instagram as on WhatsApp, not on storefront", () => {
    expect(showsWindowBadge("messenger")).toBe(true);
    expect(showsWindowBadge("instagram")).toBe(true);
    expect(showsWindowBadge("whatsapp")).toBe(true);
    expect(showsWindowBadge("storefront")).toBe(false);
  });
  it("the dialog names the conversation for a DM thread", () => {
    expect(deleteCopy("messenger").confirm).toBe("Delete the conversation");
  });
  it("the pane uses the delete helper; the window is now a line above the box, only in its last 2 hours, so no badge is drawn", () => {
    const src = readFileSync("src/components/inbox/conversations-pane.tsx", "utf8");
    expect(src).toContain("offersDeleteContact(");
    expect(src).not.toContain("showsWindowBadge");
    expect(readFileSync("src/components/inbox/reply-area.tsx", "utf8")).toContain("useWindowLine(");
  });
});
