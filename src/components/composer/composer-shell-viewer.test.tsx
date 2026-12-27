import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ role: "viewer" as string | undefined, bare: false }));
vi.mock("@/providers/auth-provider", () => ({
  useOptionalAuth: () => (h.bare ? null : { orgs: [{ _id: "o1", role: h.role }], org: { _id: "o1" } }),
}));

const { ComposerShell } = await import("./composer-shell");

const draw = () =>
  renderToStaticMarkup(
    <ComposerShell mode="compose" actionsSlot={<button type="button">Cancel</button>}>
      <div>body</div>
    </ComposerShell>,
  );
const drawSchedule = () =>
  renderToStaticMarkup(
    <ComposerShell mode="schedule" scheduleView={{ noun: "post", onBack: () => undefined, scheduler: <button type="button">Confirm schedule</button> }} />,
  );
const fieldsetOff = (html: string) => /<fieldset[^>]*\sdisabled/.test(html);

describe("ComposerShell, FX-ROLES S2-04", () => {
  it("a viewer is told why, and the non-write buttons in the action bar stay on (the host switches off only its write buttons)", () => {
    h.role = "viewer";
    h.bare = false;
    const html = draw();
    expect(html).toContain("Viewers can&#x27;t publish, schedule or reply.");
    expect(fieldsetOff(html)).toBe(false);
    expect(html).toContain("Cancel");
  });
  it("schedule mode: a viewer's scheduler is switched off, Back to editing stays on, with the line", () => {
    h.role = "viewer";
    h.bare = false;
    const html = drawSchedule();
    expect(html).toMatch(/<fieldset[^>]*\sdisabled[^>]*>.*Confirm schedule/);
    expect(html.indexOf("Back to editing")).toBeLessThan(html.indexOf("<fieldset"));
    expect(html).toContain("Viewers can&#x27;t publish, schedule or reply.");
  });
  it("an editor's schedule mode is live and silent", () => {
    h.role = "editor";
    h.bare = false;
    const html = drawSchedule();
    expect(fieldsetOff(html)).toBe(false);
    expect(html).not.toContain("Viewers can");
  });
  it("outside the auth provider nothing is said or switched off", () => {
    h.bare = true;
    expect(draw()).not.toContain("Viewers can");
    expect(fieldsetOff(drawSchedule())).toBe(false);
  });
});
