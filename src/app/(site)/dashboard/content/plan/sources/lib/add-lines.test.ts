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
  it("★works out what each line is: a feed, an Instagram account (a bare @name), YouTube, a plain website", () => {
    expect(typeOf("https://thespicepost.example/feed")).toBe("rss");
    expect(typeOf("@keralakitchens")).toBe("instagram_handle");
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
    expect(candidates.map((c) => [c.identifier, c.type])).toEqual([
      ["https://thespicepost.example/feed", "rss"],
      ["@keralakitchens", "instagram_handle"],
      ["https://a.example", "website"],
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
    const out = withEdits(pasted, imported, {
      [editKey("https://a.example/feed")]: { name: " My feed ", frequency: "weekly" },
      [editKey("@k")]: { leaveOut: true },
    });
    expect(out.map((c) => [c.name, c.frequency, c.identifier])).toEqual([["My feed", "weekly", "https://a.example/feed"], ["B", "daily", "https://b.example/feed"]]);
  });
  it("a change of kind carries to the request", () => {
    const [c] = withEdits(pasted, [], { "@k": { type: "x_handle" } }).filter((x) => x.identifier === "@k");
    expect(toCreate(c!)).toEqual({ type: "x_handle", identifier: "@k", displayName: "@k", fetchFrequency: "daily" });
  });
});
