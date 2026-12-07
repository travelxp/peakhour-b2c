import { describe, it, expect } from "vitest";
import { rowBlockedReason, rowForGoal } from "./meta-goal-rules";
import type { SettingRow } from "@/lib/channel-settings-spec";

const row = (key: string, values: string[]) => ({ key, options: values.map((value) => ({ value, label: value })) }) as unknown as SettingRow;

describe("what the goal allows on Instagram and Facebook", () => {
  it("★the flexible format is offered for Sales goals only", () => {
    const fmt = row("format", ["single", "carousel", "flexible"]);
    for (const g of ["orders", "win_back"]) expect(rowForGoal("meta", fmt, g).options!.map((o) => o.value)).toEqual(["single", "carousel", "flexible"]);
    for (const g of ["leads", "visits", "awareness", "boost_post"]) expect(rowForGoal("meta", fmt, g).options!.map((o) => o.value)).toEqual(["single", "carousel"]);
  });
  it("★the instant form and its details are offered for Leads only, with the reason", () => {
    for (const k of ["instant_form", "instant_form_fields", "instant_form_privacy_url"]) {
      expect(rowBlockedReason("meta", k, "leads")).toBeNull();
      expect(rowBlockedReason("meta", k, "orders")).toMatch(/only available when the goal is Leads/);
    }
    expect(rowBlockedReason("meta", "cta", "orders")).toBeNull();
    expect(rowBlockedReason("google", "instant_form", "orders")).toBeNull();
  });
  it("the Instant form conversion location is Leads only", () => {
    const d = row("destination_type", ["WEBSITE", "ON_AD"]);
    expect(rowForGoal("meta", d, "orders").options!.map((o) => o.value)).toEqual(["WEBSITE"]);
    expect(rowForGoal("meta", d, "leads").options!.map((o) => o.value)).toEqual(["WEBSITE", "ON_AD"]);
  });
});
