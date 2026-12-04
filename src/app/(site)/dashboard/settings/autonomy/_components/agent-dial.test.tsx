import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentDial } from "./agent-dial";

describe("AgentDial", () => {
  it("shows the four steps in order", () => {
    const html = renderToStaticMarkup(<AgentDial label="Commerce pricing" value="suggest" />);
    const order = ["Watch", "Suggest", "Ask me first", "On its own"].map((w) => html.indexOf(`>${w}<`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("a person who cannot raise has the steps above the saved one disabled", () => {
    const html = renderToStaticMarkup(<AgentDial label="Commerce pricing" value="suggest" saved="suggest" canRaise={false} />);
    expect(html.match(/ data-disabled/g)?.length).toBe(2);
  });
  it("read-only disables every step but the current one", () => {
    const html = renderToStaticMarkup(<AgentDial label="Growth ads" value="ask" readOnly />);
    expect(html.match(/ data-disabled/g)?.length).toBe(3);
  });
});
