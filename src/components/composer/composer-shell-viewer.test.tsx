import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ role: "viewer" as string | undefined, bare: false }));
vi.mock("@/providers/auth-provider", () => ({
  useOptionalAuth: () => (h.bare ? null : { orgs: [{ _id: "o1", role: h.role }], org: { _id: "o1" } }),
}));

const { ComposerShell } = await import("./composer-shell");

const draw = () =>
  renderToStaticMarkup(
    <ComposerShell mode="compose" actionsSlot={<button type="button">Publish</button>}>
      <div>body</div>
    </ComposerShell>,
  );

describe("ComposerShell, FX-ROLES S2-04", () => {
  it("a viewer's publish button is switched off with the short line", () => {
    h.role = "viewer";
    h.bare = false;
    const html = draw();
    expect(html).toMatch(/<fieldset[^>]*\sdisabled/);
    expect(html).toContain("Viewers can&#x27;t publish, schedule or reply.");
  });
  it("an editor's button is on and there is no line", () => {
    h.role = "editor";
    h.bare = false;
    const html = draw();
    expect(html).not.toMatch(/<fieldset[^>]*\sdisabled/);
    expect(html).not.toContain("Viewers can");
  });
  it("outside the auth provider nothing is said or switched off", () => {
    h.bare = true;
    const html = draw();
    expect(html).not.toMatch(/<fieldset[^>]*\sdisabled/);
    expect(html).not.toContain("Viewers can");
  });
});
