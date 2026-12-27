// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { OpmlParseError, parseOpml } from "./parse-opml";

const opml = (body: string, head = "") => `<?xml version="1.0"?>${head}<opml version="2.0"><body>${body}</body></opml>`;

describe("parseOpml: a file is untrusted input", () => {
  it("reads feeds", () => {
    const rows = parseOpml(opml(`<outline text="Spice Post" xmlUrl="https://spicepost.example/feed"/>`));
    expect(rows).toMatchObject([{ type: "rss", identifier: "https://spicepost.example/feed", displayName: "Spice Post" }]);
  });

  it("★an outline whose address is javascript:, data:, file: or ftp: is skipped, never added", () => {
    const rows = parseOpml(
      opml(
        [
          `<outline text="a" xmlUrl="javascript:alert(1)"/>`,
          `<outline text="b" htmlUrl="data:text/html;base64,AAAA"/>`,
          `<outline text="c" xmlUrl="file:///etc/passwd"/>`,
          `<outline text="d" xmlUrl="ftp://x.example/feed"/>`,
          `<outline text="ok" xmlUrl="http://ok.example/feed"/>`,
        ].join(""),
      ),
    );
    expect(rows.map((r) => r.identifier)).toEqual(["http://ok.example/feed"]);
  });

  it("★a file that declares entities (entity expansion) or is far too large is refused before it is parsed", () => {
    const bomb = opml(`<outline text="&a;" xmlUrl="https://a.example/feed"/>`, `<!DOCTYPE opml [<!ENTITY a "aaaaaaaaaa">]>`);
    expect(() => parseOpml(bomb)).toThrow(OpmlParseError);
    expect(() => parseOpml(opml("x".repeat(2_100_000)))).toThrow(OpmlParseError);
  });
});
