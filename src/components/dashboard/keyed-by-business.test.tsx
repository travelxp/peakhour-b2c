// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useState } from "react";

const h = vi.hoisted(() => ({ business: { _id: "biz-1" } as { _id: string } | null }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { KeyedByBusiness } = await import("./keyed-by-business");

function Form() {
  const [typed, setTyped] = useState("");
  return <input aria-label="legal name" value={typed} onChange={(e) => setTyped(e.target.value)} />;
}

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("KeyedByBusiness", () => {
  it("what was typed for one business is gone after a switch, and stays through a re-render of the same one", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const draw = () => act(() => root.render(<KeyedByBusiness><Form /></KeyedByBusiness>));
    draw();
    const input = () => host.querySelector("input") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      set.call(input(), "Old Ltd");
      input().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(input().value).toBe("Old Ltd");
    draw();
    expect(input().value).toBe("Old Ltd");
    h.business = { _id: "biz-2" };
    draw();
    expect(input().value).toBe("");
  });
});
