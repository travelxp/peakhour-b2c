import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StudioSteps, type StudioStep } from "./studio-steps";

const states = (html: string) => [...html.matchAll(/data-state="(\w+)"/g)].map((m) => m[1]);

describe("StudioSteps", () => {
  it("lists the four steps in order under one label", () => {
    const html = renderToStaticMarkup(<StudioSteps current={1} />);
    expect(html).toContain('aria-label="The four steps"');
    const at = ["Choose what to make", "Describe it, make previews", "Heart the ones you like", "Make the final"].map((t) => html.indexOf(t));
    expect(at.every((x) => x > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it.each<[StudioStep, string[]]>([
    [1, ["current", "next", "next", "next"]],
    [2, ["done", "current", "next", "next"]],
    [3, ["done", "done", "current", "next"]],
    [4, ["done", "done", "done", "current"]],
  ])("step %i: earlier ones done, this one current", (current, expected) => {
    const html = renderToStaticMarkup(<StudioSteps current={current} />);
    expect(states(html)).toEqual(expected);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html.match(/<li[^>]*aria-current="step"[^>]*data-state="current"/)).not.toBeNull();
  });
  it("allDone ticks all four and marks none current", () => {
    const html = renderToStaticMarkup(<StudioSteps current={3} allDone />);
    expect(states(html)).toEqual(["done", "done", "done", "done"]);
    expect(html).not.toContain("aria-current");
  });
  it("a words post has three steps and the third is choosing the option", () => {
    const html = renderToStaticMarkup(<StudioSteps current={3} words />);
    expect(html).toContain("Choose the option you like");
    expect(html).not.toContain("Make the final");
    expect(html).not.toContain("Heart the ones you like");
    expect(states(html)).toEqual(["done", "done", "current"]);
    expect(states(renderToStaticMarkup(<StudioSteps current={3} words allDone />))).toEqual(["done", "done", "done"]);
  });
});
