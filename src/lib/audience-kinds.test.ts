import { describe, expect, it } from "vitest";
import { KIND_CHIPS, kindLabel, kindParam } from "./audience-library-rules";

describe("the audience kind chips", () => {
  it("are the drawn five, All first", () => {
    expect(KIND_CHIPS.map((c) => c.label)).toEqual(["All", "Your customers", "Site visitors", "Roles and searches", "Interests"]);
  });
  it("send a known kind to the api, and nothing for All or a stale value", () => {
    expect(kindParam("customers")).toBe("customers");
    expect(kindParam("roles")).toBe("roles");
    expect(kindParam("all")).toBeUndefined();
    expect(kindParam("nonsense")).toBeUndefined();
  });
  it("name an audience that fits none of them in words, never blank", () => {
    expect(kindLabel(null)).toBe("Place, age or other");
    expect(kindLabel("visitors")).toBe("Site visitors");
  });
});
