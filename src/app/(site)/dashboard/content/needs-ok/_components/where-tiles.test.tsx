// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { WhereTiles } from "./where-tiles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("WhereTiles", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  it("★the Your drafts tile opens Create with the Drafts list open, and says the count the list shows", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    act(() => createRoot(host).render(<WhereTiles needsOk={2} drafts={5} scheduled={1} />));
    const tile = [...host.querySelectorAll("a")].find((a) => /Your drafts/.test(a.textContent ?? ""))!;
    expect(tile.getAttribute("href")).toBe("/dashboard/content/create?drafts=1");
    expect(tile.textContent).toContain("5");
  });
});
