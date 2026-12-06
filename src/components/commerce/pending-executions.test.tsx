// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON } from "@/lib/commerce-decide";

type Mut = { mutate: ReturnType<typeof vi.fn>; isPending: boolean; variables: string | undefined };
const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  list: { data: { items: [] as unknown[] }, isLoading: false, isError: false, refetch: vi.fn() },
  approve: {} as Mut,
  execute: {} as Mut,
  revert: {} as Mut,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-actions", () => ({
  useCommerceActions: () => h.list,
  useApproveAction: () => h.approve,
  useExecuteAction: () => h.execute,
  useRevertAction: () => h.revert,
}));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));

const { PendingExecutions } = await import("./pending-executions");

const item = (id: string, status: string, extra: object = {}) => ({ id, title: `Markdown ${id}`, agent: "pricer", status, capability: { mode: "execute", reason: "" }, ...extra });
const mut = (): Mut => ({ mutate: vi.fn(), isPending: false, variables: undefined });

let container: HTMLDivElement;
let root: Root;
const show = (...items: unknown[]) => {
  h.list.data = { items };
  act(() => root.render(<PendingExecutions />));
};
const rowOf = (id: string) => [...container.querySelectorAll("li")].find((li) => li.textContent?.includes(`Markdown ${id}`))!;
const btn = (scope: ParentNode, label: string) => [...scope.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
const click = (b: HTMLButtonElement | undefined) => act(() => b!.click());

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.list = { data: { items: [] }, isLoading: false, isError: false, refetch: vi.fn() };
  h.approve = mut(); h.execute = mut(); h.revert = mut();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Ready to ship", () => {
  it("says so when nothing is waiting", () => {
    show();
    expect(container.textContent).toContain("Nothing waiting to ship");
  });
  it("a failed read says so and offers Try again, never the empty text", () => {
    h.list.isError = true;
    show();
    expect(container.textContent).not.toContain("Nothing waiting to ship");
    expect(container.textContent).toContain("what is ready to ship");
    click(btn(container, "Try again"));
    expect(h.list.refetch).toHaveBeenCalledTimes(1);
  });
  it("each real button fires its own hook with the row id", () => {
    show(item("a1", "proposed"), item("a2", "approved"), item("a3", "executed"));
    click(btn(rowOf("a1"), "Approve"));
    click(btn(rowOf("a2"), "Ship it"));
    click(btn(rowOf("a3"), "Revert"));
    expect(h.approve.mutate).toHaveBeenCalledExactlyOnceWith("a1");
    expect(h.execute.mutate).toHaveBeenCalledExactlyOnceWith("a2");
    expect(h.revert.mutate).toHaveBeenCalledExactlyOnceWith("a3");
  });
  it("an approved action that can only stage says Stage before the click", () => {
    show(item("a1", "approved", { capability: { mode: "stage", reason: "Advisory only." } }));
    expect(btn(rowOf("a1"), "Stage")).toBeTruthy();
    expect(rowOf("a1").textContent).toContain("Advisory only.");
  });
  it("an unconfirmed write says Undo to be sure; an executing one shows no button at all", () => {
    show(item("a1", "outcome_unknown"), item("a2", "executing"));
    expect(btn(rowOf("a1"), "Undo to be sure")).toBeTruthy();
    expect(rowOf("a2").querySelectorAll("button").length).toBe(0);
  });
});

describe("double submit", () => {
  it("while a row's approve is in flight only that row's Approve is off", () => {
    h.approve = { ...mut(), isPending: true, variables: "a1" };
    show(item("a1", "proposed"), item("a2", "proposed"));
    expect(btn(rowOf("a1"), "Approve")!.disabled).toBe(true);
    expect(btn(rowOf("a2"), "Approve")!.disabled).toBe(false);
  });
  it("one mutation's flight does not disable another mutation's button on the same row", () => {
    h.execute = { ...mut(), isPending: true, variables: "a1" };
    show(item("a1", "approved"), item("a2", "executed"), item("a3", "executed"));
    expect(btn(rowOf("a1"), "Ship it")!.disabled).toBe(true);
    expect(btn(rowOf("a2"), "Revert")!.disabled).toBe(false);
  });
  it("a revert in flight turns off that row's Revert and not the next row's", () => {
    h.revert = { ...mut(), isPending: true, variables: "a2" };
    show(item("a2", "executed"), item("a3", "executed"));
    expect(btn(rowOf("a2"), "Revert")!.disabled).toBe(true);
    expect(btn(rowOf("a3"), "Revert")!.disabled).toBe(false);
  });
});

describe("role gate on Ready to ship (OA5)", () => {
  it("an editor cannot approve or ship but can undo; a click on a locked button does nothing", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show(item("a1", "proposed"), item("a2", "approved"), item("a3", "executed"));
    const approve = btn(rowOf("a1"), "Approve")!;
    expect(approve.disabled).toBe(true);
    expect(approve.title).toBe(DECIDER_REASON);
    expect(rowOf("a1").textContent).toContain(ROLE_NOTICE);
    expect(btn(rowOf("a2"), "Ship it")!.disabled).toBe(true);
    expect(btn(rowOf("a3"), "Revert")!.disabled).toBe(false);
    click(approve);
    expect(h.approve.mutate).not.toHaveBeenCalled();
  });
  it("a viewer cannot undo; the reason shows", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show(item("a3", "executed"));
    const revert = btn(rowOf("a3"), "Revert")!;
    expect(revert.disabled).toBe(true);
    expect(revert.title).toBe(SAFETY_REASON);
    expect(rowOf("a3").textContent).toContain(SAFETY_REASON);
  });
  it("an owner or admin has nothing locked and no notice", () => {
    show(item("a2", "approved"));
    expect(btn(rowOf("a2"), "Ship it")!.disabled).toBe(false);
    expect(container.querySelector("[data-slot=role-notice]")).toBeNull();
  });
});
