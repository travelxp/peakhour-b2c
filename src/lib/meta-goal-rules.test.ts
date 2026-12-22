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
  it("★a boosted post is shown as it stands: the rows that write an ad are blocked with it chosen, and only then", () => {
    for (const k of ["primary_texts", "headlines", "descriptions", "cta", "url_tags", "enhancements", "landing_link"]) {
      expect(rowBlockedReason("meta", k, "boost_post", true)).toMatch(/shown as it is/);
      expect(rowBlockedReason("meta", k, "boost_post", false)).toBeNull();
    }
    expect(rowBlockedReason("meta", "format", "boost_post", true)).toBeNull();
    expect(rowBlockedReason("google", "cta", "boost_post", true)).toBeNull();
  });
  it("the post to boost goes with the Boost a post goal; On post is offered for it alone", () => {
    expect(rowBlockedReason("meta", "boost_post", "boost_post")).toBeNull();
    expect(rowBlockedReason("meta", "boost_post", "orders")).toMatch(/Boost a post/);
    const d = row("destination_type", ["WEBSITE", "ON_AD", "ON_POST"]);
    expect(rowForGoal("meta", d, "boost_post").options!.map((o) => o.value)).toEqual(["WEBSITE", "ON_POST"]);
    expect(rowForGoal("meta", d, "leads").options!.map((o) => o.value)).toEqual(["WEBSITE", "ON_AD"]);
  });
});
