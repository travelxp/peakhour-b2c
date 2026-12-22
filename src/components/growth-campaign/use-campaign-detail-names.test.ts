import { describe, expect, it } from "vitest";
import { actionRows } from "@/lib/campaign-page-words";
import { metaAdRows, tiktokAdRows } from "./use-campaign-detail";

describe("CAMPDET round 4: an ad Meta gave no name is unnamed (never named \"Ad\" in the Changes tab)", () => {
  const ad = (name: string | undefined) => ({ id: "a1", name, adsetId: "s1", status: "ACTIVE" }) as unknown as Parameters<typeof metaAdRows>[0][number];
  it("an empty or blank name is the stand-in with the unnamed flag; a real name is kept", () => {
    const [empty, blank, real] = metaAdRows([ad(""), ad("   "), ad("Hamper on white")]);
    expect(empty).toMatchObject({ name: "Ad", unnamed: true });
    expect(blank).toMatchObject({ name: "Ad", unnamed: true });
    expect(real).toMatchObject({ name: "Hamper on white" });
    expect(real).not.toHaveProperty("unnamed");
  });
});

describe("CAMPDET round 9: an unnamed TikTok ad is never shown as \"Ad: Ad\"", () => {
  it("★the api's named:false makes the ad unnamed; a real name (even \"Ad\") is kept as a name", () => {
    const [stand, real, realAd] = tiktokAdRows([{ id: "1", name: "Ad", named: false, status: "enable" }, { id: "2", name: "Hamper", named: true, status: "disable" }, { id: "3", name: "Ad", named: true, status: "enable" }]);
    expect(stand).toMatchObject({ name: "Ad", unnamed: true, status: "active" });
    expect(real).not.toHaveProperty("unnamed");
    expect(realAd).not.toHaveProperty("unnamed");
  });
  it("★the Changes row for an unnamed ad has no Ad line (the page's name lookup refuses the stand-in)", () => {
    const ads = tiktokAdRows([{ id: "1", name: "Ad", named: false, status: "enable" }]);
    const nameOf = (id: string) => { const a = ads.find((x) => x.id === id); return a && !a.unnamed ? a.name : undefined; };
    const rows = actionRows({ changes: [{ setting: "adStatus", label: "Paused an ad", from: "ACTIVE", to: "PAUSED", subject: { kind: "ad", id: "1" } }] } as never, nameOf);
    expect(rows).toEqual([{ label: "Status", value: "Running to Paused" }]);
  });
});
