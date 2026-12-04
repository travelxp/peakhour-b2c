import { describe, it, expect } from "vitest";
import { META_VIRTUAL_CARDS, capabilitySwitchedOff } from "./integrations-meta";

const card = (k: string) => META_VIRTUAL_CARDS.find((c) => c.capabilityKey === k)!;
const off = { capabilities: { whatsapp: { enabled: false }, pages: { enabled: false } } };

describe("capabilitySwitchedOff", () => {
  it("WhatsApp has no switch: a stale enabled:false flag is ignored", () => {
    expect(capabilitySwitchedOff(card("whatsapp"), off)).toBe(false);
  });
  it("Pages, Instagram and Ads keep theirs", () => {
    expect(capabilitySwitchedOff(card("pages"), off)).toBe(true);
    expect(capabilitySwitchedOff(card("ads"), off)).toBe(false);
  });
});
