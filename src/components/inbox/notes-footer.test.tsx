// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NotesPanelView } from "./notes-panel";
import { NOTE_LABEL } from "@/lib/inbox-desk";

const noop = () => {};
const footerOf = (body = "") => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <NotesPanelView notes={[]} label={NOTE_LABEL} me="u1" role="editor" state="ready" body={body} onBody={noop} saving={false} onAdd={noop} onDelete={noop} deletingId={null} error={null} onMention={noop} team={[{ userId: "u2", name: "Joseph", role: "editor" }]} />,
  );
  return host.querySelector('[data-slot="note-footer"]')!;
};
const has = (el: Element, ...cls: string[]) => cls.every((c) => el.classList.contains(c));

describe("the note footer in the narrow side panel", () => {
  it("wraps onto a second line instead of breaking its words, and none of its parts shrinks", () => {
    const footer = footerOf();
    expect(has(footer, "flex", "flex-wrap")).toBe(true);
    const counter = footer.children[0]!;
    expect(counter.textContent).toBe("2000 left");
    expect(has(counter, "shrink-0", "whitespace-nowrap")).toBe(true);
    expect(has(footer.querySelector('button[aria-label="Mention a teammate"]')!, "shrink-0", "whitespace-nowrap")).toBe(true);
    const add = [...footer.querySelectorAll("button")].find((b) => b.textContent === "Add note")!;
    expect(has(add, "shrink-0", "whitespace-nowrap", "ml-auto")).toBe(true);
  });
  it("over the limit it says how many over, never a negative count", () => {
    const counter = footerOf("x".repeat(2003)).children[0]!;
    expect(counter.textContent).toBe("3 over");
    expect(counter.classList.contains("text-destructive")).toBe(true);
  });
});
