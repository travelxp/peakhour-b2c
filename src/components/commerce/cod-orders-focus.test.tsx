// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search) }));

afterEach(() => { document.body.innerHTML = ""; });

describe("useFocusedOrder (?order=)", () => {
  async function run(search: string, id: string) {
    h.search = search;
    const { useFocusedOrder } = await import("./cod-orders-page");
    const seen: boolean[] = [];
    function Probe() { seen.push(useFocusedOrder(id)); return <div data-order-id={id} />; }
    const el = document.createElement("div");
    document.body.appendChild(el);
    await act(async () => createRoot(el).render(<Probe />));
    return seen.at(-1);
  }
  it("marks only the row the link names", async () => {
    expect(await run("order=abc123", "abc123")).toBe(true);
    expect(await run("order=abc123", "other")).toBe(false);
    expect(await run("", "abc123")).toBe(false);
  });
});
