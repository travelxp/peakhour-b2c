import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CeilingRefusalButton } from "./ceiling-refusal-button";
import { ceilingRefusalFix } from "@/lib/ads-ceiling-refusal";

describe("CeilingRefusalButton", () => {
  it("is one link to the fix, labelled for it", () => {
    const fix = ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { noTimeZone: true })!;
    const out = renderToStaticMarkup(<CeilingRefusalButton fix={fix} />);
    expect(out).toContain('href="/dashboard/growth/rules"');
    expect(out).toContain("Open Rules");
  });
});
