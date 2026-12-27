// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));
// The module's export throws the way a failed chunk does when the loader reads it.
vi.mock("@/components/ui/sidebar-mobile-sheet", () => ({
  get MobileSidebarSheet() {
    throw Object.assign(new Error("Failed to load chunk /_next/static/chunks/sheet.js"), { name: "ChunkLoadError" });
  },
}));
vi.spyOn(console, "error").mockImplementation(() => undefined);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { Sidebar, SidebarProvider, SidebarTrigger } = await import("@/components/ui/sidebar");

const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

describe("phone drawer when its chunk cannot load", () => {
  it("still opens and closes, with the nav links, Reload and Escape", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(
        <SidebarProvider>
          <Sidebar><nav><button type="button" data-href="/dashboard/inbox">Inbox</button></nav></Sidebar>
          <SidebarTrigger />
        </SidebarProvider>,
      );
    });
    await tick();
    expect(el.textContent).not.toContain("Inbox");
    await act(async () => { el.querySelector<HTMLButtonElement>("[data-sidebar='trigger']")!.click(); });
    await tick();
    expect(document.querySelector("[data-slot='sidebar-fallback']")).not.toBeNull();
    expect(el.querySelector("[data-href='/dashboard/inbox']")).not.toBeNull();
    expect([...el.querySelectorAll("a")].some((a) => a.textContent === "Reload")).toBe(true);
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(el.querySelector("[data-slot='sidebar-fallback']")).toBeNull();
  });
});
