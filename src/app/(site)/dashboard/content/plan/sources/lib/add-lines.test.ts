import { describe, expect, it } from "vitest";
import { cleanLine, editKey, nameOf, parseLines, toCreate, typeOf, withEdits } from "./add-lines";

describe("cleanLine", () => {
  it("keeps a link, adds https to a bare address, lowercases a handle, and refuses a sentence", () => {
    expect(cleanLine("  https://a.example/Feed  ")).toBe("https://a.example/Feed");
    expect(cleanLine("thespicepost.example/feed")).toBe("https://thespicepost.example/feed");
    expect(cleanLine("@KeralaKitchens,")).toBe("@keralakitchens");
    expect(cleanLine("hello world")).toBeNull();
    expect(cleanLine("12345")).toBeNull();
    expect(cleanLine("https://localhost")).toBeNull();
    expect(cleanLine("")).toBeNull();
  });
});

describe("typeOf", () => {
  it("★works out what each line is: a feed, YouTube, X, a plain website (a bare @name is asked, see parseLines)", () => {
    expect(typeOf("https://thespicepost.example/feed")).toBe("rss");
    expect(typeOf("https://www.youtube.com/@malabar")).toBe("youtube_channel");
    expect(typeOf("https://x.com/rossbaines")).toBe("x_handle");
    expect(typeOf("https://tablestory.in/blog")).toBe("website");
  });
  it("names a source by its address without www, a handle as itself", () => {
    expect(nameOf("https://www.tablestory.in/blog")).toBe("tablestory.in/blog");
    expect(nameOf("https://thespicepost.example/feed")).toBe("thespicepost.example");
    expect(nameOf("@keralakitchens")).toBe("@keralakitchens");
  });
});

describe("parseLines", () => {
  it("★one source a line, the same address once, and the lines that are not links reported", () => {
    const { candidates, bad } = parseLines("thespicepost.example/feed\n\n@keralakitchens\nTHESPICEPOST.example/feed\nnot a link\r\nhttps://a.example");
    expect(candidates.map((c) => [c.identifier, c.type, Boolean(c.ambiguous)])).toEqual([
      ["https://thespicepost.example/feed", "rss", false],
      ["@keralakitchens", "x_handle", true],
      ["https://a.example", "website", false],
    ]);
    expect(bad).toEqual([{ line: "not a link" }]);
    expect(candidates.every((c) => c.frequency === "daily")).toBe(true);
  });
  it("nothing typed is nothing to add", () => {
    expect(parseLines("  \n ")).toEqual({ candidates: [], bad: [] });
  });
});

describe("withEdits", () => {
  const pasted = parseLines("https://a.example/feed\n@k").candidates;
  const imported = [{ identifier: "https://b.example/feed", type: "rss" as const, name: "B", frequency: "daily" as const, fromFile: true }, { identifier: "https://A.example/feed", type: "rss" as const, name: "dup", frequency: "daily" as const }];
  it("★applies a change, drops what was left out, and lists the imported ones after the pasted ones without repeating an address", () => {
    const out = withEdits(
      pasted,
      imported,
      new Map([
        [editKey("https://a.example/feed"), { name: " My feed ", frequency: "weekly" as const }],
        [editKey("@k"), { leaveOut: true }],
      ]),
    );
    expect(out.map((c) => [c.name, c.frequency, c.identifier])).toEqual([[" My feed ", "weekly", "https://a.example/feed"], ["B", "daily", "https://b.example/feed"]]);
  });
  it("★a bare @name is undecided until X or Instagram is chosen; choosing carries to the request", () => {
    expect(withEdits(pasted, [], new Map()).find((x) => x.identifier === "@k")!.ambiguous).toBe(true);
    const [c] = withEdits(pasted, [], new Map([["@k", { type: "instagram_handle" as const }]])).filter((x) => x.identifier === "@k");
    expect(c!.ambiguous).toBe(false);
    expect(toCreate(c!)).toEqual({ type: "instagram_handle", identifier: "@k", displayName: "@k", fetchFrequency: "daily" });
  });
  it("★the name is shown as typed (a trailing space stays while typing 'My feed') and trimmed only in the request", () => {
    const typing = withEdits(pasted, [], new Map([[editKey("https://a.example/feed"), { name: "My " }]])).find((x) => x.identifier === "https://a.example/feed")!;
    expect(typing.name).toBe("My ");
    expect(toCreate({ ...typing, name: " My feed " }).displayName).toBe("My feed");
    expect(toCreate({ ...typing, name: "   " }).displayName).toBe("a.example");
  });
  it("★two links that differ only in the case of the path are two addresses; scheme and host case do not matter", () => {
    expect(editKey("https://A.example/Feed")).toBe(editKey("HTTPS://a.EXAMPLE/Feed"));
    expect(editKey("https://a.example/Feed")).not.toBe(editKey("https://a.example/feed"));
    expect(parseLines("https://a.example/Feed\nhttps://a.example/feed").candidates).toHaveLength(2);
    expect(editKey("@K")).toBe(editKey("@k"));
  });
});

describe("hostile pasted text", () => {
  it("★a long run of commas or semicolons is handled in linear time", () => {
    const start = Date.now();
    expect(cleanLine("a.example/feed" + ",".repeat(4000) + "x")).toBeNull();
    expect(cleanLine("a.example/feed" + ";,".repeat(1000))).toBe("https://a.example/feed");
    expect(parseLines(("," .repeat(100_000) + "x\n").repeat(3)).bad).toHaveLength(3);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it("★a very long line is refused before any pattern runs on it", () => {
    expect(cleanLine("https://a.example/" + "a".repeat(5000))).toBeNull();
    expect(cleanLine("@" + "a".repeat(5000))).toBeNull();
  });

  it("★a javascript:, data: or file: line is never a source", () => {
    for (const line of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "file:///etc/passwd", "vbscript:x", "JaVaScRiPt://a.b/%0aalert(1)"]) expect(cleanLine(line), line).toBeNull();
  });
});

describe("★a line named like an object property is just a line", () => {
  it("__proto__ and constructor are keys like any other", () => {
    for (const line of ["@__proto__", "@constructor", "constructor.example/feed"]) {
      const { candidates } = parseLines(line);
      const out = withEdits(candidates, [], new Map([[editKey(candidates[0]!.identifier), { name: "x" }]]));
      expect(out).toHaveLength(1);
      expect(out[0]!.name).toBe("x");
      expect(({} as Record<string, unknown>).name).toBeUndefined();
    }
  });
});
