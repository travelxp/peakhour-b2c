// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TeamMember } from "@/lib/auth";
import { MembersCard } from "./members-card";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = async (node: React.ReactElement) => act(async () => root.render(node));
const chip = (label: string, text: string) => [...host.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${label}"] button`)].find((b) => b.textContent === text)!;
const member = (over: Partial<TeamMember>): TeamMember => ({ userId: "m", email: "joe@x.co", name: "Joseph", role: "editor", lastLoginAt: null, isOwner: false, areas: ["support"], ...over });
const base = { currentRole: "owner", currentUserId: "o", busyUserIds: new Set<string>(), onRole: vi.fn(), onRemove: vi.fn() };

describe("MembersCard, round 3", () => {
  it("a change sends exactly the areas chosen", async () => {
    const onAreas = vi.fn();
    await render(<MembersCard {...base} members={[member({})]} onAreas={onAreas} />);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    expect(onAreas).toHaveBeenCalledWith("m", ["support", "sales"]);
  });
  it("★A VIEWER'S ROW OFFERS NO AREAS: no toggles are drawn, and it says so", async () => {
    await render(<MembersCard {...base} members={[member({ role: "viewer", areas: [] })]} onAreas={vi.fn()} />);
    expect(host.querySelector('[role="group"][aria-label="Areas of Joseph"]')).toBeNull();
    expect(host.textContent).toContain("None for a Viewer");
  });
  it("until the signed-in person is known a member's area toggles are not drawn either", async () => {
    await render(<MembersCard {...base} currentUserId={null} members={[member({})]} onAreas={vi.fn()} />);
    expect(host.querySelector('[role="group"][aria-label="Areas of Joseph"]')).toBeNull();
    expect(host.textContent).toContain("Support"); // read as plain pills
  });
  it("★A CO-OWNER'S AREAS ARE AN OWNER'S TO CHANGE: an admin sees pills, an owner sees the toggles (as the api allows)", async () => {
    const co = member({ userId: "c", name: "Chitra", email: "c@x.co", role: "owner", areas: ["sales"] });
    await render(<MembersCard {...base} currentRole="admin" currentUserId="a" members={[co]} onAreas={vi.fn()} />);
    expect(host.querySelector('[role="group"][aria-label="Areas of Chitra"]')).toBeNull();
    expect(host.textContent).toContain("Sales");
    await render(<MembersCard {...base} currentRole="owner" currentUserId="o" members={[co]} onAreas={vi.fn()} />);
    expect(host.querySelector('[role="group"][aria-label="Areas of Chitra"]')).not.toBeNull();
  });
});

describe("MembersCard, the owner's row", () => {
  it("★WHEN THE OWNER'S AREAS CANNOT BE CHANGED THEIR OTHER AREAS ARE STILL SHOWN as pills, next to Owner · all queues", async () => {
    const owner: TeamMember = { userId: "o", email: "asha@x.co", name: "Asha", role: "owner", lastLoginAt: null, isOwner: true, areas: ["owner", "support", "sales"] };
    await render(<MembersCard members={[owner]} currentRole="editor" currentUserId="e" busyUserIds={new Set()} onRole={vi.fn()} onAreas={vi.fn()} onRemove={vi.fn()} />);
    expect(host.querySelector('[role="group"][aria-label="Areas of Asha"]')).toBeNull();
    const text = host.textContent ?? "";
    expect(text).toContain("Owner · all queues");
    expect(text).toContain("Support");
    expect(text).toContain("Sales");
  });
  it("★CHANGING THE OWNER'S AREAS KEEPS A STORED 'owner' AREA IN WHAT IS SENT (the chooser hides it, a save must not drop it)", async () => {
    const owner: TeamMember = { userId: "o", email: "asha@x.co", name: "Asha", role: "owner", lastLoginAt: null, isOwner: true, areas: ["owner", "support"] };
    const onAreas = vi.fn();
    await act(async () => root.render(<MembersCard members={[owner]} currentRole="admin" currentUserId="a" busyUserIds={new Set()} onRole={vi.fn()} onAreas={onAreas} onRemove={vi.fn()} />));
    const sales = [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Areas of Asha"] button')].find((b) => b.textContent === "Sales")!;
    await act(async () => sales.click());
    expect(onAreas).toHaveBeenCalledWith("o", ["support", "sales", "owner"]);
  });
});
