// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ActionButton } from "@/components/growth-campaign/sdk-controls";
import { AskPriceButton } from "@/components/ask/ask-ui";
import { AGENT_FREE_ATTR, PAUSE_SENTENCE, planAgentAllow } from "@/lib/agent-allow";

afterEach(() => { document.body.innerHTML = ""; });
const put = (html: string) => { document.body.innerHTML = html; };

describe("planAgentAllow fails closed", () => {
  it("fills and picks run; an unmarked button asks the person and is refused with nobody to ask", async () => {
    put("<button>Regenerate</button>");
    const asked: string[] = [];
    const allow = planAgentAllow((s) => { asked.push(s); return false; });
    expect(await allow({ action: "setValue", label: "Name" })).toBe(true);
    expect(await allow({ action: "press", label: "Regenerate" })).toBe(false);
    expect(asked).toHaveLength(1);
    expect(await planAgentAllow()({ action: "press", label: "Regenerate" })).toBe(false);
  });
  it("a control named by aria-labelledby is free by that name, and an unmarked twin is not", async () => {
    put(`<button ${AGENT_FREE_ATTR}="" aria-labelledby="t1"><b id="t1">Pick me</b><span>long fact</span></button><button aria-labelledby="t2"><b id="t2">Other</b></button>`);
    const allow = planAgentAllow();
    expect(await allow({ action: "press", label: "Pick me" })).toBe(true);
    expect(await allow({ action: "press", label: "Other" })).toBe(false);
  });
  it("a button runs free only with data-agent-free", async () => {
    put(`<button ${AGENT_FREE_ATTR}="">Save paused</button><button>Suggest a reply</button>`);
    const allow = planAgentAllow();
    expect(await allow({ action: "press", label: "Save paused" })).toBe(true);
    expect(await allow({ action: "press", label: "Suggest a reply" })).toBe(false);
  });
  it("a priced control asks even when marked free, and a confirm sentence is never a token", async () => {
    put(`<button ${AGENT_FREE_ATTR}="" data-agent-confirm="Costs 3 Peaks">Go</button>`);
    expect(await planAgentAllow()({ action: "press", label: "Go", confirm: "Costs 3 Peaks" })).toBe(false);
    expect(await planAgentAllow()({ action: "press", label: "Save", confirm: PAUSE_SENTENCE })).toBe(false);
  });
  it("two controls with one name need both marked", async () => {
    put(`<button ${AGENT_FREE_ATTR}="">Next</button><button>Next</button>`);
    expect(await planAgentAllow()({ action: "press", label: "Next" })).toBe(false);
  });
  it("the Ask panel is invisible to the match", async () => {
    put(`<aside data-agent-hidden=""><button ${AGENT_FREE_ATTR}="">Next</button></aside>`);
    expect(await planAgentAllow()({ action: "press", label: "Next" })).toBe(false);
  });
});

describe("a priced control always carries a confirm", () => {
  it("ActionButton and AskPriceButton with a price above zero ask the person; free ones do not", () => {
    expect(renderToStaticMarkup(<ActionButton price={5}>Go</ActionButton>)).toContain("data-agent-confirm");
    expect(renderToStaticMarkup(<AskPriceButton price={5}>Go</AskPriceButton>)).toContain("data-agent-confirm");
    expect(renderToStaticMarkup(<ActionButton price={0}>Go</ActionButton>)).not.toContain("data-agent-confirm");
    expect(renderToStaticMarkup(<AskPriceButton price={0}>Go</AskPriceButton>)).not.toContain("data-agent-confirm");
  });
});
