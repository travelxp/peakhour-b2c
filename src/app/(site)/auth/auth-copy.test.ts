import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PILLARS } from "@/components/concept/img";
import { HOME_MODULES } from "@/content/pages/home";
import { CAPABILITIES } from "@/lib/seo/capabilities";
import { PANEL, PANEL_HEADLINE } from "./auth-copy";

// The panel is the five products of the homepage (owner, 2026-12-28).
describe("/auth sign-in panel", () => {
  const src = readFileSync(path.join(__dirname, "auth-flow.tsx"), "utf8");
  const panel = [`${PANEL_HEADLINE.lead} ${PANEL_HEADLINE.mark}`, ...PANEL.map((i) => i.line)].join("\n");
  const line = (pillar: string) => PANEL.find((i) => i.pillar === pillar)!.line;

  it("is the homepage's five products, in its order", () => {
    expect(PANEL.map((i) => i.pillar)).toEqual(PILLARS.map((p) => p.key));
  });

  // ★A product cannot be "Live" at sign-in and "Coming soon" on the homepage: when a capability's status moves, this fails.
  it("gives each product the status the homepage gives it", () => {
    const shown = (s: string) => (s === "live" || s === "beta" ? s : "soon");
    for (const item of PANEL) {
      const name = PILLARS.find((p) => p.key === item.pillar)!.name;
      expect(item.status, name).toBe(shown(HOME_MODULES.find((m) => m.title === name)!.status));
    }
  });

  // ★Every line shortens an approved claim and names it. Wording is reviewed by hand (shortened, never widened); this pins the link.
  it("ties every live or beta line to approved claims whose status holds, and speaks of a coming one in the future", () => {
    const approved = new Map(CAPABILITIES.flatMap((c) => c.approvedClaims.map((a) => [a.id, a.requires] as const)));
    for (const item of PANEL) {
      if (item.status === "soon") {
        expect(item.claims, item.pillar).toEqual([]);
        expect(item.line, item.pillar).toMatch(/^Will /);
        continue;
      }
      expect(item.claims.length, item.pillar).toBeGreaterThan(0);
      for (const id of item.claims) {
        expect(item.status === "live" ? ["live"] : ["live", "beta"], `${item.pillar}: ${id}`).toContain(approved.get(id));
      }
    }
  });

  it("keeps the limits of the claims it shortens", () => {
    expect(line("content")).toMatch(/posts approved content/); // not "what you approve": auto-approve exists
    expect(line("growth")).toMatch(/Drafts .* for you to approve/);
    expect(line("presence")).toMatch(/Prepares changes .* for an admin to approve/);
  });

  // Owner, 2026-11-16: the sign-in door is generic, not a Shopify app's.
  it("names no channel in the headline", () => {
    expect(`${PANEL_HEADLINE.lead} ${PANEL_HEADLINE.mark}`).not.toMatch(/Shopify|WooCommerce|WordPress|WhatsApp|Amazon|Google/);
  });

  it("makes up no status, number or price", () => {
    for (const text of [src, panel]) {
      expect(text).not.toMatch(/leads in inbox|Inbox clear|conversations resolved/i);
      expect(text).not.toMatch(/Free trial of every module|every module free/i);
    }
    expect(panel).not.toMatch(/[\d₹£$€™]/);
  });
});

describe("/auth ticks follow the signup door", () => {
  it("a gated door says the trial starts on approval; an open door says it starts now; no trial, no trial tick", async () => {
    const { signupTicks } = await import("./auth-copy");
    expect(signupTicks(14, true, "waitlist_only")).toEqual(["14-day free trial once approved · No credit card", "We’ll email your link"]);
    expect(signupTicks(14, false, "open")).toEqual(["14-day free trial · No credit card", "Live the same day"]);
    expect(signupTicks(null, true, "waitlist_only")).toEqual(["We’ll email your link"]);
  });
});

describe("/auth ticks fail closed", () => {
  it("an unreadable signup mode shows no trial tick", async () => {
    const { signupTicks } = await import("./auth-copy");
    expect(signupTicks(14, true, undefined)).toEqual(["We’ll email your link"]);
    expect(signupTicks(14, true, null)).toEqual(["We’ll email your link"]);
  });
});
