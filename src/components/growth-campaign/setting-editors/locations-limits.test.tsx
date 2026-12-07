import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { draftPlan } from "@/lib/api/campaign-plan";
import { placesLimits } from "@/lib/places-limits";
import { LocationsEditor } from "./locations-editor";

const plan = (on: Record<string, boolean>) => {
  const p = draftPlan({ goal: "orders", text: "x", budget: 1000 }, { id: "p", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });
  for (const k of Object.keys(p.apps)) (p.apps as Record<string, { on: boolean }>)[k] = { ...(p.apps as Record<string, { on: boolean }>)[k]!, on: !!on[k] };
  return p;
};
const row = { key: "locations_language", label: "Locations", type: "locations", availability: "editable" } as never;
const value = { include: [{ kind: "city", key: "Pune", name: "Pune", radiusKm: 25 }], exclude: [] };

describe("places the channel cannot take", () => {
  it("★LinkedIn offers no radius; Google offers none with Shopping or YouTube on, and all three with Search alone", () => {
    expect(placesLimits(plan({}), "linkedin")?.noRadius).toMatch(/whole places/);
    expect(placesLimits(plan({ google_search: true }), "google")).toBeUndefined();
    const g = placesLimits(plan({ google_search: true, google_shopping: true }), "google")!;
    expect(g.noRadius).toContain("Radius and leaving places out work for Search only");
    expect(g.noRadius).toContain("Shopping shows in whole places");
    expect(g.noExclude).toBe(true);
    expect(placesLimits(plan({ youtube: true }), "google")?.noExclude).toBe(true);
    expect(placesLimits(plan({ google_shopping: true }), "meta")).toBeUndefined();
  });
  it("★the editor hides the radius picker and Leave out where the channel refuses them, says why, and lets an old radius be removed", () => {
    const html = (places?: ReturnType<typeof placesLimits>) => renderToStaticMarkup(<LocationsEditor row={row} channel="linkedin" value={value as never} onChange={() => {}} places={places} />);
    const open = html();
    expect(open).toContain("25 km around");
    const shut = html({ noRadius: "Radius works for Search only.", noExclude: true });
    expect(shut).not.toContain("25 km around");
    expect(shut).toContain("Radius works for Search only.");
    expect(shut).toContain("Remove its 25 km radius");
    expect(shut).not.toContain(">Leave out<");
  });
});
