import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Settings > Autonomy > Presence holiday hours, rendered for real with the hooks it reads stubbed. Killer titles are load-bearing (mutations in the PR body). */
const st = vi.hoisted(() => ({
  auto: { isPending: false, isError: false, refetch: () => {}, data: { mode: "ask", canSet: true, modes: ["off", "ask", "auto"] } } as Record<string, unknown>,
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never) }));
vi.mock("@/hooks/use-presence-edit", () => ({
  useHolidayAutonomy: () => st.auto,
  useHolidaySet: () => ({ setMode: { mutate() {}, isPending: false, isError: false } }),
}));
const { HolidayAutonomyCard } = await import("./holiday-card");
const html = () => renderToStaticMarkup(createElement(HolidayAutonomyCard));

describe("Autonomy: Presence holiday hours", () => {
  it("★★★an owner or admin sees Off, Ask me first and Send by itself, with the saved one chosen and nothing disabled", () => {
    st.auto = { isPending: false, isError: false, refetch() {}, data: { mode: "ask", canSet: true, modes: ["off", "ask", "auto"] } };
    const h = html();
    for (const w of ["Off", "Ask me first", "Send by itself", "Prepare holiday hours from my holiday calendar", "4 weeks ahead"]) expect(h).toContain(w);
    expect(h).toMatch(/data-state="on"[^>]*>Ask me first/);
    expect(h).not.toContain("Only an owner or admin can change this.");
    expect(h).not.toMatch(/<button[^>]*\bdisabled=""/);
    expect(h).toContain("Send by itself is for owners and admins only.");
  });
  it("★★★a viewer or editor cannot set it: the choices are disabled and they are told who can", () => {
    st.auto = { isPending: false, isError: false, refetch() {}, data: { mode: "auto", canSet: false, modes: ["off", "ask", "auto"] } };
    const h = html();
    expect(h).toContain("Only an owner or admin can change this.");
    expect(h).toMatch(/<button[^>]*\bdisabled=""[^>]*>Send by itself/);
    expect(h).toContain("Peakhour sends them 4 weeks ahead and tells you in Activity.");
  });
  it("★★a read that failed says so and offers a retry, never a default setting", () => {
    st.auto = { isPending: false, isError: true, refetch() {}, data: undefined };
    const h = html();
    expect(h).toMatch(/Try again|Retry/);
    expect(h).not.toContain("Ask me first");
  });
  it("loading is not a setting", () => {
    st.auto = { isPending: true, isError: false, refetch() {}, data: undefined };
    expect(html()).not.toContain("Send by itself");
  });
  it("the Autonomy screen lists the card, and the card never mentions the assistant approving", () => {
    const screen = readFileSync(join(__dirname, "autonomy-screen.tsx"), "utf8");
    expect(screen).toContain("<HolidayAutonomyCard />");
    expect(readFileSync(join(__dirname, "holiday-card.tsx"), "utf8")).toContain("the assistant or a teammate proposes always wait for a person");
  });
});
