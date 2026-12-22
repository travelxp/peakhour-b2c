import { describe, expect, it } from "vitest";
import { signupDoor } from "./signup-door";

describe("signupDoor", () => {
  it("promises no trial when the catalog could not be read", () => {
    const d = signupDoor(undefined, 14);
    expect(d.cta.label).toBe("Get started");
    expect(d.openSignup).toBe(false);
    expect(d.when).toBe("none");
  });
  it("names the trial when the door is open and the catalog gives one", () => {
    const d = signupDoor("open", 14);
    expect(d.cta.label).toBe("Start free trial");
    expect(d.openSignup).toBe(true);
    expect(d.when).toBe("now");
  });
  it("says on approval for a waitlist", () => {
    const d = signupDoor("waitlist_only", 14);
    expect(d.cta.label).toBe("Join the waitlist");
    expect(d.openSignup).toBe(false);
    expect(d.when).toBe("on_approval");
  });
});
