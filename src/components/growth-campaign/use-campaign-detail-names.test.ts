import { describe, expect, it } from "vitest";
import { metaAdRows } from "./use-campaign-detail";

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
