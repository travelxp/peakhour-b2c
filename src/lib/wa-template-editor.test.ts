import { describe, expect, it } from "vitest";
import { languageNameOf, addableLanguages, blanksOf, fromStored, localChecks, nameFromTitle, renderPreview, titleFromName, toStored, type EditorState } from "./wa-template-editor";

describe("blanks", () => {
  it("numbers blanks by first appearance, once each, and keeps examples by name", () => {
    const r = toStored("Hi {customer name}, order {order number} is late, sorry {Customer Name}.", [{ label: "order number", example: "TS-1042" }]);
    expect(r.text).toBe("Hi {{1}}, order {{2}} is late, sorry {{1}}.");
    expect(r.variables).toEqual([{ label: "customer name", example: "" }, { label: "order number", example: "TS-1042" }]);
  });
  it("round-trips through Meta's numbers and puts the names back", () => {
    const friendly = "Hi {customer name}, order {order number} is late";
    const s = toStored(friendly);
    expect(fromStored(s.text, s.variables)).toBe(friendly);
  });
  it("a stored blank with no stored name reads as a detail, never a bare number", () => {
    expect(fromStored("Hi {{1}} and {{2}}", [{ label: "customer name", example: "" }])).toBe("Hi {customer name} and {detail 2}");
  });
  it("leaves Meta's own double braces alone", () => {
    expect(blanksOf("Hi {{1}}")).toEqual([]);
  });
  it("the preview shows each example, or the name while there is none", () => {
    expect(renderPreview("Hi {customer name}, {order number}", [{ label: "customer name", example: "Lakshmi" }, { label: "order number", example: "" }])).toBe("Hi Lakshmi, order number");
  });
});

describe("checks before Meta reads it", () => {
  const ok: EditorState = { name: "late", kind: "service", body: "Hi {customer name}, your order is running late. Sorry about that.", header: "", footer: "", variables: [{ label: "customer name", example: "Lakshmi" }] };
  const titles = (s: EditorState) => localChecks(s).filter((c) => c.tone === "fix").map((c) => c.title);
  it("passes a whole message", () => {
    expect(titles(ok)).toEqual([]);
    expect(localChecks(ok).every((c) => c.tone === "ok")).toBe(true);
  });
  it("asks for an example for every gold word", () => {
    expect(titles({ ...ok, variables: [{ label: "customer name", example: " " }] })).toEqual(["Add an example for “customer name”"]);
  });
  it("refuses a message that starts or ends with a gold word, as Meta does", () => {
    expect(titles({ ...ok, body: "{customer name} your order is late" })).toContain("Don't start or end the message with a gold word");
    expect(titles({ ...ok, body: "Your order is late, {customer name}." })).toContain("Don't start or end the message with a gold word");
  });
  it("asks for words and a name, and holds Meta's lengths", () => {
    expect(titles({ ...ok, body: "", name: "" })).toEqual(["Write the message", "Give it a name"]);
    expect(titles({ ...ok, body: "x".repeat(1025), variables: [] })).toEqual(["The message is too long"]);
    expect(titles({ ...ok, header: "h".repeat(61) })).toEqual(["The heading is too long"]);
    expect(titles({ ...ok, header: "Hi {name}" })).toEqual(["The heading can't have gold words"]);
  });
});

describe("names and languages", () => {
  it("a typed title becomes the api's snake_case name and back", () => {
    expect(nameFromTitle("Order delayed!")).toBe("order_delayed");
    expect(nameFromTitle("  Café déjà vu  ")).toBe("cafe_deja_vu");
    expect(titleFromName("order_delayed")).toBe("Order delayed");
  });
  it("a language already there can't be picked again, whatever its spelling", () => {
    const left = addableLanguages(["en", "pt-br"]).map((l) => l.code);
    expect(left).not.toContain("en");
    expect(left).not.toContain("pt_BR");
    expect(left).toContain("ml");
  });
});

describe("language names", () => {
  it("a missing language reads as English instead of crashing", () => {
    expect(languageNameOf(undefined)).toBe("English");
    expect(languageNameOf("")).toBe("English");
    expect(languageNameOf("pt-br")).toBe("Portuguese (Brazil)");
  });
});
