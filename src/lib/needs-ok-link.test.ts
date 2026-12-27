import { describe, expect, it } from "vitest";
import { needsOkItemFromOld, needsOkLink } from "./needs-ok-link";

describe("needs your OK links", () => {
  it("use the row key the screen reads: <kind>:<id>", () => {
    expect(needsOkLink("batch", "a1")).toBe("/dashboard/content/needs-ok?item=batch%3Aa1");
    expect(needsOkLink("news", "n1")).toBe("/dashboard/content/needs-ok?item=news%3An1");
    expect(needsOkLink("idea", "i1")).toBe("/dashboard/content/needs-ok?item=idea%3Ai1");
  });
  it("an old repurposed:<id> key is a batch", () => {
    expect(needsOkItemFromOld("repurposed:a1")).toBe("batch:a1");
    expect(needsOkItemFromOld("idea:i1")).toBe("idea:i1");
  });
});
