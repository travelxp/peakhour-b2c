import { describe, expect, it } from "vitest";
import { NOT_FOUND_DESTINATIONS, OWNER_LOOKUP_PATH, guessDestination } from "./dashboard-not-found";

describe("Console 404", () => {
  it("offers five real destinations, and Support is not guessed from nothing", () => {
    expect(NOT_FOUND_DESTINATIONS).toHaveLength(5);
    for (const d of NOT_FOUND_DESTINATIONS) expect(d.href).toMatch(/^\/dashboard\//);
  });

  it("a page that moved is sent to where it went", () => {
    expect(guessDestination("/dashboard/studio/library")!.href).toBe("/dashboard/drive?filter=studio");
    expect(guessDestination("/dashboard/media/abc")!.href).toBe("/dashboard/drive");
    expect(guessDestination("/dashboard/content/x-ads")!.href).toBe("/dashboard/growth/campaigns");
    expect(guessDestination("/dashboard/commerce/demand")!.href).toBe("/dashboard/inbox/asks");
  });

  it("a typo next to a known page is caught, and nothing is guessed from nothing", () => {
    expect(guessDestination("/dashboard/drve")?.href).toBe("/dashboard/drive");
    expect(guessDestination("/dashboard/zzzzzzzz")).toBeNull();
    expect(guessDestination("/elsewhere/drive")).toBeNull();
  });

  it("only a Content idea link is looked up in other businesses", () => {
    expect(OWNER_LOOKUP_PATH.test("/dashboard/strategist/0123456789abcdef01234567")).toBe(true);
    expect(OWNER_LOOKUP_PATH.test("/dashboard/strategist/x")).toBe(false);
  });
});
