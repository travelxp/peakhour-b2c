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

describe("MembersCard, the owner's row", () => {
  it("★CHANGING THE OWNER'S AREAS KEEPS A STORED 'owner' AREA IN WHAT IS SENT (the chooser hides it, a save must not drop it)", async () => {
    const owner: TeamMember = { userId: "o", email: "asha@x.co", name: "Asha", role: "owner", lastLoginAt: null, isOwner: true, areas: ["owner", "support"] };
    const onAreas = vi.fn();
    await act(async () => root.render(<MembersCard members={[owner]} currentRole="admin" currentUserId="a" busyUserIds={new Set()} onRole={vi.fn()} onAreas={onAreas} onRemove={vi.fn()} />));
    const sales = [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Areas of Asha"] button')].find((b) => b.textContent === "Sales")!;
    await act(async () => sales.click());
    expect(onAreas).toHaveBeenCalledWith("o", ["support", "sales", "owner"]);
  });
});
