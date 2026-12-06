import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement, ReactNode } from "react";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON } from "@/lib/commerce-decide";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  list: { data: { items: [] as unknown[] }, isLoading: false, isError: false, refetch: () => {} },
  approve: { mutate: vi.fn(), isPending: false, variables: undefined as string | undefined },
  execute: { mutate: vi.fn(), isPending: false, variables: undefined as string | undefined },
  revert: { mutate: vi.fn(), isPending: false, variables: undefined as string | undefined },
}));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-actions", () => ({
  useCommerceActions: () => h.list,
  useApproveAction: () => h.approve,
  useExecuteAction: () => h.execute,
  useRevertAction: () => h.revert,
}));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));

const { PendingExecutions, ActionRow } = await import("./pending-executions");

const item = (status: string, extra: object = {}) => ({ id: "a1", title: "Markdown", agent: "pricer", status, capability: { mode: "execute", reason: "" }, ...extra });
const setItems = (...items: unknown[]) => { h.list.data = { items }; };
const html = () => renderToStaticMarkup(<PendingExecutions />);

/** Every element in a tree whose props satisfy `pred`, expanding function components one level at a time. */
function find(node: ReactNode, pred: (p: Record<string, unknown>, type: unknown) => boolean, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) node.forEach((n) => find(n, pred, out));
  else if (node && typeof node === "object" && "props" in node) {
    const el = node as ReactElement<Record<string, unknown>>;
    if (pred(el.props, el.type)) out.push(el);
    find(el.props.children as ReactNode, pred, out);
  }
  return out;
}
const row = (status: string) => ActionRow({ item: item(status) as never, busy: false, canDecide: h.access.canDecide, canAct: h.access.canAct, onApprove: vi.fn(), onExecute: vi.fn(), onRevert: vi.fn() });
const buttonText = (el: ReactElement<{ children?: ReactNode }>) => renderToStaticMarkup(<>{el.props.children}</>).replace(/<[^>]+>/g, "").trim();
const button = (tree: ReactNode, label: string) => find(tree, (p, t) => typeof t === "function" && "size" in p).find((b) => buttonText(b as never).includes(label))!;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.list = { data: { items: [] }, isLoading: false, isError: false, refetch: () => {} };
  for (const m of [h.approve, h.execute, h.revert]) { m.mutate.mockClear(); m.isPending = false; m.variables = undefined; }
});

describe("Ready to ship", () => {
  it("says so when nothing is waiting", () => {
    expect(html()).toContain("Nothing waiting to ship");
  });
  it("is an error state, not an empty list, when the read fails", () => {
    h.list.isError = true;
    expect(html()).not.toContain("Nothing waiting to ship");
  });
  it("routes each status to its button and calls the right hook with the id", () => {
    setItems(item("proposed"), item("approved", { id: "a2" }), item("executed", { id: "a3" }));
    const tree = PendingExecutions() as ReactElement;
    const rows = find(tree, (p, t) => t === ActionRow);
    (rows[0]!.props as { onApprove: () => void }).onApprove();
    (rows[1]!.props as { onExecute: () => void }).onExecute();
    (rows[2]!.props as { onRevert: () => void }).onRevert();
    expect(h.approve.mutate).toHaveBeenCalledWith("a1");
    expect(h.execute.mutate).toHaveBeenCalledWith("a2");
    expect(h.revert.mutate).toHaveBeenCalledWith("a3");
  });
  it("an unconfirmed write says Undo to be sure; an executing one shows no undo", () => {
    expect(renderToStaticMarkup(row("outcome_unknown"))).toContain("Undo to be sure");
    const executing = renderToStaticMarkup(row("executing"));
    expect(executing).not.toMatch(/Revert|Undo/);
    expect(executing).not.toContain("<button");
  });
});

describe("role gate on Ready to ship (OA5)", () => {
  it("an editor cannot approve or ship but can undo; the notice names why", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    const proposed = row("proposed");
    expect(button(proposed, "Approve").props).toMatchObject({ disabled: true, title: DECIDER_REASON });
    expect(renderToStaticMarkup(proposed)).toContain(ROLE_NOTICE);
    expect(button(row("approved"), "Ship it").props).toMatchObject({ disabled: true, title: DECIDER_REASON });
    expect(button(row("executed"), "Revert").props).toMatchObject({ disabled: false, title: undefined });
  });
  it("a viewer cannot undo; the reason shows", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    const executed = row("executed");
    expect(button(executed, "Revert").props).toMatchObject({ disabled: true, title: SAFETY_REASON });
    expect(renderToStaticMarkup(executed)).toContain(SAFETY_REASON);
  });
  it("an owner or admin has nothing locked and no notice", () => {
    expect((button(row("approved"), "Ship it").props as { disabled: boolean }).disabled).toBe(false);
    expect(renderToStaticMarkup(row("approved"))).not.toContain("role-notice");
  });
});
