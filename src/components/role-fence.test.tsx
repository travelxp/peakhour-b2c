import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ role: "viewer" as string | undefined, bare: false }));
vi.mock("@/providers/auth-provider", () => ({
  useOptionalAuth: () => (h.bare ? null : { orgs: [{ _id: "o1", role: h.role }], org: { _id: "o1" } }),
}));

const { RoleFence } = await import("./role-fence");

const draw = (needs: "edit" | "manage", what: string) => renderToStaticMarkup(<RoleFence needs={needs} what={what}><button type="button">Go</button></RoleFence>);
const off = (html: string) => /<fieldset[^>]*\sdisabled/.test(html);

describe("RoleFence (FX-ROLES): controls the api would refuse are off, with one line", () => {
  it("a viewer cannot approve content, publish an entry, approve a creative, change a conversion or submit a template", () => {
    h.role = "viewer";
    h.bare = false;
    for (const what of ["approve or schedule content", "publish to a channel", "approve a creative", "change conversion tracking", "submit a template to Meta"]) {
      const html = draw("edit", what);
      expect(off(html), what).toBe(true);
      expect(html).toContain(`Viewers can&#x27;t ${what}.`);
    }
  });
  it("an editor passes an edit fence but not a manage fence, and says who can", () => {
    h.role = "editor";
    h.bare = false;
    expect(off(draw("edit", "publish"))).toBe(false);
    const html = draw("manage", "add a business");
    expect(off(html)).toBe(true);
    expect(html).toContain("Only an owner or admin can add a business.");
  });
  it("an admin passes both", () => {
    h.role = "admin";
    h.bare = false;
    expect(off(draw("manage", "x"))).toBe(false);
    expect(draw("edit", "x")).not.toContain("Viewers can");
  });
  it("is enabled and silent while the organisations load, and outside the provider (no flash)", () => {
    h.role = undefined;
    h.bare = true;
    expect(off(draw("edit", "x"))).toBe(false);
    expect(draw("edit", "x")).not.toContain("can&#x27;t");
  });
});
