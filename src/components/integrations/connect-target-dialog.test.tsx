// @vitest-environment jsdom
/**
 * CX-1: a connect says which business and organization it is for, before it leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

type Biz = { _id: string; name: string; planActive?: boolean };
const h = vi.hoisted(() => ({
  auth: null as null | Record<string, unknown>,
  switchBusiness: vi.fn(),
  switchOrg: vi.fn(),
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
  h.switchBusiness.mockReset();
  h.switchOrg.mockReset();
  h.auth = {
    org: { _id: "o1", name: "Table Story Ltd" },
    orgs: [{ _id: "o1", name: "Table Story Ltd" }, { _id: "o2", name: "Quests" }],
    business: { _id: "b1", name: "Table Story" },
    businesses: [{ _id: "b1", name: "Table Story" }, { _id: "b2", name: "Cafe", planActive: true }, { _id: "b3", name: "Locked", planActive: false }] as Biz[],
    switchBusiness: h.switchBusiness,
    switchOrg: h.switchOrg,
  };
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
    h.auth = { ...h.auth, org: { _id: "o1", name: "Peakhour Platform", isPlatformOrg: true }, business: { _id: "b1", name: "Peakhour" } };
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

  it("a pick in the picker switches (announced) and CANCELS the connect: nothing continues across a switch", async () => {
    show();
    act(() => button("Switch business").click());
    expect(document.body.querySelector('[data-testid="workspace-picker"]')).not.toBeNull();
    // a business without a plan is locked, and the active one is not a target
    expect((document.body.querySelector('[data-testid="pick-business-b3"]') as HTMLButtonElement).disabled).toBe(true);
    expect((document.body.querySelector('[data-testid="pick-business-b1"]') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      (document.body.querySelector('[data-testid="pick-business-b2"]') as HTMLButtonElement).click();
    });
    expect(h.switchBusiness).toHaveBeenCalledWith("b2", { announce: true });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("another organization is picked in the same list", async () => {
    show();
    act(() => button("Switch business").click());
    await act(async () => {
      (document.body.querySelector('[data-testid="pick-org-o2"]') as HTMLButtonElement).click();
    });
    expect(h.switchOrg).toHaveBeenCalledWith("o2", { announce: true });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("a Reconnect has no Switch business", () => {
    act(() => {
      root.render(<ConnectTargetDialog open verb="Reconnect" providerName="Facebook" onConfirm={onConfirm} onCancel={onCancel} />);
    });
    expect(button("Switch business")).toBeUndefined();
  });

  it("Connect is disabled, with one line why, while no business is pinned", () => {
    h.auth = { ...h.auth, business: null };
    show();
    expect(button("Connect").disabled).toBe(true);
    expect(document.body.querySelector('[data-testid="connect-target-choose"]')?.textContent).toBe("Choose a business first");
    act(() => button("Connect").click());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("pressing Connect proceeds and does not also report a cancel", () => {
    show();
    act(() => button("Connect").click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("Reconnect wording on the title, the line and the button", () => {
    act(() => {
      root.render(<ConnectTargetDialog open verb="Reconnect" providerName="Facebook" onConfirm={onConfirm} onCancel={onCancel} />);
    });
    expect(document.body.textContent).toContain("Reconnect Facebook?");
    expect(document.body.querySelector('[data-testid="connect-target-line"]')?.textContent).toContain("Reconnect Facebook to Table Story");
    act(() => button("Reconnect").click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
