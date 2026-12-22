// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { installDomStubs, mount, settle, type Mounted } from "./__tests__/dom";

const { default: AskMarkdown, safeUrl } = await import("./ask-markdown");
let m: Mounted;
beforeAll(installDomStubs);
afterEach(() => m?.unmount());

describe("AskMarkdown", () => {
  it("draws a markdown table, list and bold", async () => {
    m = await mount(<AskMarkdown text={"| Business | Sales |\n|---|---|\n| Kochi | 41,200 |\n\n- one\n- two\n\n**bold**"} />);
    expect(m.container.querySelectorAll("table th")).toHaveLength(2);
    expect(m.container.querySelector("td")?.textContent).toBe("Kochi");
    expect(m.container.querySelectorAll("li")).toHaveLength(2);
    expect(m.container.querySelector("strong")?.textContent).toBe("bold");
  });
  it("never draws raw HTML the model writes", async () => {
    m = await mount(<AskMarkdown text={'hello <img src=x onerror="alert(1)"> <script>alert(2)</script> <b>x</b>'} />);
    expect(m.container.querySelector("img, script, b")).toBeNull();
  });
  it("drops a javascript: link but keeps the words, and opens an external link safely", async () => {
    m = await mount(<AskMarkdown text={"[bad](javascript:alert(1)) [good](https://example.com/a) [own](/dashboard/growth)"} />);
    const links = [...m.container.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://example.com/a", "/dashboard/growth"]);
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].getAttribute("rel")).toContain("noopener");
    expect(links[1].getAttribute("target")).toBeNull();
    expect(m.container.textContent).toContain("bad");
  });
  it("draws a link that leaves the site through a backslash as plain words", async () => {
    m = await mount(<AskMarkdown text={"[x](/\\evil.example) [y](/%5cevil.example) [ok](/dashboard/growth)"} />);
    expect([...m.container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/dashboard/growth"]);
    expect(m.container.innerHTML).not.toContain("evil.example");
  });
  it("never draws a markdown or HTML image, so nothing is fetched without a click", async () => {
    m = await mount(<AskMarkdown text={'before ![](https://evil.test/?d=secret) ![alt text](https://evil.test/p.png "t") <img src="https://evil.test/x"> after'} />);
    expect(m.container.querySelector("img")).toBeNull();
    expect(m.container.innerHTML).not.toContain("evil.test");
    expect(m.container.textContent).toContain("before");
    expect(m.container.textContent).toContain("after");
  });
  it("safeUrl keeps http(s), mailto, paths and anchors only", () => {
    expect(safeUrl("https://a.b")).toBe("https://a.b");
    expect(safeUrl("mailto:a@b.c")).toBe("mailto:a@b.c");
    expect(safeUrl("#x")).toBe("#x");
    for (const bad of ["javascript:1", "data:text/html,x", "//evil.test", "vbscript:1", "/\\evil.example", "/%5cevil.example", "/%2f%2fevil.example"]) expect(safeUrl(bad)).toBe("");
    expect(safeUrl("/ok/path?x=1#y")).toBe("/ok/path?x=1#y");
  });
  it("AskText shows plain text first, then the markdown", async () => {
    const { AskText } = await import("./ask-markdown-lazy");
    m = await mount(<AskText text="**hi**" />);
    await settle(50);
    expect(m.container.querySelector("strong")?.textContent).toBe("hi");
  });
});
