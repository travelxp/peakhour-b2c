import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NavCountBadge } from "./sidebar-nav";

const html = (props: { count: number; description: string; atLeast?: boolean }) => renderToStaticMarkup(createElement(NavCountBadge, props));

describe("NavCountBadge", () => {
  it("shows 9+ past nine, whether or not the count is a floor; the exact figure is in the title and the screen-reader text", () => {
    const h = html({ count: 50, atLeast: true, description: "At least 50 things waiting" });
    expect(h).toMatch(/aria-hidden="true"[^>]*>9\+</);
    expect(h).toContain('title="At least 50 things waiting"');
    expect(h).toMatch(/sr-only">At least 50 things waiting</);
  });
  it("a floor under ten shows its number with a plus", () => {
    expect(html({ count: 3, atLeast: true, description: "At least 3" })).toMatch(/>3\+</);
    expect(html({ count: 3, description: "3" })).toMatch(/>3</);
  });
});
