import { describe, it, expect } from "vitest";
import { META_VIRTUAL_CARDS, capabilitySwitchedOff } from "./integrations-meta";

const card = (k: string) => META_VIRTUAL_CARDS.find((c) => c.capabilityKey === k)!;
const off = { capabilities: { whatsapp: { enabled: false }, pages: { enabled: false }, instagram: { enabled: false }, ads: { enabled: false } } };

describe("capabilitySwitchedOff", () => {
  it("WhatsApp has no switch: a stale enabled:false flag is ignored", () => {
    expect(capabilitySwitchedOff(card("whatsapp"), off)).toBe(false);
  });
  it("Pages, Instagram and Ads keep theirs", () => {
    expect(capabilitySwitchedOff(card("pages"), off)).toBe(true);
    expect(capabilitySwitchedOff(card("instagram"), off)).toBe(true);
    expect(capabilitySwitchedOff(card("ads"), off)).toBe(true);
  });
  it("a missing key or missing capabilities is not switched off", () => {
    expect(capabilitySwitchedOff(card("ads"), { capabilities: { pages: { enabled: false } } })).toBe(false);
    expect(capabilitySwitchedOff(card("pages"), {})).toBe(false);
    expect(capabilitySwitchedOff(card("pages"), undefined)).toBe(false);
  });
});
