// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** The Comments header's "Assigned to": the Content area's people, who may change it, and a failed read that is not "no one". */
const h = vi.hoisted(() => ({ members: { data: undefined as unknown, isError: false, refetch: vi.fn() }, note: null as string | null, update: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/hooks/use-control-plane", () => ({ CONTROL_PLANE_MEMBERS_KEY: "/v1/auth/team/members", useOrgMembers: () => h.members }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => h.note }));
vi.mock("@/lib/auth", () => ({ updateMemberAreas: (...a: unknown[]) => h.update(...a) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: h.invalidate }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const { AssignedTo } = await import("./assigned-to");

const member = (userId: string, name: string, areas: string[], over: Record<string, unknown> = {}) => ({ userId, email: `${userId}@t.in`, name, role: "member", lastLoginAt: null, isOwner: false, areas, ...over });
let host: HTMLDivElement;
let root: Root;
const render = async () => {
  await act(async () => root.render(<AssignedTo />));
};
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.members = { data: [member("t", "Tara Sebastian", ["owner"], { isOwner: true, role: "owner" }), member("m", "Meera Nair", ["content"]), member("a", "Anjali Menon", ["support"])], isError: false, refetch: vi.fn() };
  h.note = null;
  h.update.mockReset().mockResolvedValue({});
  h.invalidate.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.replaceChildren();
});

describe("Assigned to", () => {
  it("says who looks after Comments, and the menu is closed until it is pressed", async () => {
    await render();
    expect(host.textContent).toContain("Assigned to Meera Nair");
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });
  it("an owner or admin ticks a person and only the Content area changes", async () => {
    await render();
    await act(async () => (host.querySelector('[data-slot="assigned-to"]') as HTMLButtonElement).click());
    const box = document.body.querySelector('input[aria-label="Anjali Menon looks after Comments"]') as HTMLInputElement;
    expect(box).not.toBeNull();
    await act(async () => box.click());
    expect(h.update).toHaveBeenCalledWith("a", ["support", "content"]);
    expect(h.invalidate).toHaveBeenCalled();
  });
  it("a member who may not change it sees the boxes off and the reason", async () => {
    h.note = "Only an owner or admin can change who looks after Comments.";
    await render();
    await act(async () => (host.querySelector('[data-slot="assigned-to"]') as HTMLButtonElement).click());
    expect((document.body.querySelector('input[aria-label="Anjali Menon looks after Comments"]') as HTMLInputElement).disabled).toBe(true);
    expect(document.body.textContent).toContain("Only an owner or admin can change who looks after Comments.");
  });
  it("a failed read says so and offers a retry, never 'no one'", async () => {
    h.members = { data: undefined, isError: true, refetch: vi.fn() };
    await render();
    expect(host.textContent).toContain("Couldn't read who looks after Comments");
    expect(host.textContent).not.toContain("no one");
    await act(async () => (host.querySelector("button") as HTMLButtonElement).click());
    expect(h.members.refetch).toHaveBeenCalled();
  });
});
