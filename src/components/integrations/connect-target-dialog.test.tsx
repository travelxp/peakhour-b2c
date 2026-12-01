// @vitest-environment jsdom
/**
 * CX-1: a connect says which business and organization it is for, before it leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({
  auth: null as null | { org: { name: string; isPlatformOrg?: boolean } | null; business: { name: string } | null },
}));
vi.mock("@/providers/auth-provider", () => ({ useOptionalAuth: () => h.auth }));

const { ConnectTargetDialog } = await import("./connect-target-dialog");

let root: Root;
let container: HTMLDivElement;
const onConfirm = vi.fn();
const onCancel = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  onConfirm.mockReset();
  onCancel.mockReset();
  h.auth = { org: { name: "Table Story Ltd" }, business: { name: "Table Story" } };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

function show(open = true) {
  act(() => {
    root.render(<ConnectTargetDialog open={open} providerName="Facebook" onConfirm={onConfirm} onCancel={onCancel} />);
  });
}
const button = (label: string) =>
  Array.from(document.body.querySelectorAll("button")).find((b) => b.textContent === label) as HTMLButtonElement;

describe("ConnectTargetDialog", () => {
  it("names the business and the organization in bold", () => {
    show();
    const line = document.body.querySelector('[data-testid="connect-target-line"]')!;
    expect(line.textContent).toContain("Connect Facebook to Table Story in Table Story Ltd?");
    expect(Array.from(line.querySelectorAll("strong")).map((s) => s.textContent)).toEqual(["Table Story", "Table Story Ltd"]);
    expect(document.body.querySelector('[data-testid="connect-target-platform"]')).toBeNull();
  });

  it("warns when the active organization is Peakhour's own platform organization", () => {
    h.auth = { org: { name: "Peakhour Platform", isPlatformOrg: true }, business: { name: "Peakhour" } };
    show();
    expect(document.body.querySelector('[data-testid="connect-target-platform"]')?.textContent).toContain(
      "This is Peakhour's own platform organization, not a merchant.",
    );
  });

  it("cancel does not proceed", () => {
    show();
    act(() => button("Cancel").click());
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it("Connect proceeds", () => {
    show();
    act(() => button("Connect").click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("Switch business closes the confirm and asks the sidebar to open its switcher", () => {
    const opened = vi.fn();
    window.addEventListener("peakhour:open-workspace-switcher", opened);
    show();
    act(() => button("Switch business").click());
    window.removeEventListener("peakhour:open-workspace-switcher", opened);
    expect(onCancel).toHaveBeenCalled();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
