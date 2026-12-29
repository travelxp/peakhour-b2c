import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PeaksText } from "./peaks-text";

const html = (s: string) => renderToStaticMarkup(<PeaksText>{s}</PeaksText>);
/** The words as read: tags gone. */
const words = (s: string) => html(s).replace(/<[^>]+>/g, "");
/** The text of each amount that got the icon. */
const amounts = (s: string) => [...html(s).matchAll(/data-slot="peaks-amount"><span aria-hidden="true".*?<\/svg><\/span>([^<]*)</g)].map((m) => m[1]);

describe("PeaksGlyph in a button", () => {
  it("sizes its svg inline, so Button's 16px svg rule cannot overflow the coin", () => {
    expect(html("5 Peaks")).toContain('style="width:9px;height:9px"');
  });
});

describe("PeaksText: the icon on every Peaks amount (owner, 2026-12-28)", () => {
  it.each([
    ["Up to 240 Peaks for 4 previews.", ["240 Peaks"]],
    ["up to 1,200 Peaks", ["1,200 Peaks"]],
    ["Change it · 5 Peaks", ["5 Peaks"]],
    ["It costs 1 Peak.", ["1 Peak"]],
    ["Used 40 of 500 Peaks this month", ["40 of 500 Peaks"]],
    ["You need 240 Peaks and have 100. Nothing was started.", ["240 Peaks", "100"]],
    ["The 12.5 Peaks and the 30 Peaks.", ["12.5 Peaks", "30 Peaks"]],
  ])("%s", (sentence, want) => {
    expect(amounts(sentence)).toEqual(want);
    expect(words(sentence)).toBe(sentence);
  });

  it.each(["Add Peaks", "Charged only if it works.", "Make 4 previews", "No Peaks are charged.", "· free"])("leaves %s as it was", (s) => {
    expect(html(s)).toBe(s);
  });
});
