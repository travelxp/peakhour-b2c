import { describe, it, expect } from "vitest";
import { changeLabel, includesLine, invoiceStatus, nearest5, priceLine, renewalText, safeMoney, statusPill, taxNote, trialNote } from "./subscription-copy";
import type { SubscriptionCardView } from "@/lib/api/billing-settings";

type Plan = SubscriptionCardView["plan"];
const plan = (over: Partial<Plan> = {}): Plan => ({ status: "active", name: "Peakhour Growth", amount: 4999, currency: "INR", interval: "month", renewsAt: "2027-01-01T00:00:00Z", trialEndsAt: null, trialEndedAt: null, cancelAtPeriodEnd: false, endsAt: null, includedPeaks: 25000, channel: "web", ...over });
const date = (iso: string | null | undefined) => (iso ? `D(${iso.slice(0, 10)})` : "");
const money = (n: number, c: string) => `${c} ${n}`;

describe("the subscription line", () => {
  it("is the name, the price and the term", () => {
    expect(priceLine(plan(), money)).toBe("Peakhour Growth · INR 4999 a month");
    expect(priceLine(plan({ interval: "year", amount: 49999 }), money)).toBe("Peakhour Growth · INR 49999 a year");
  });
  it("is the name alone when the price is not known (never a 0)", () => {
    expect(priceLine(plan({ amount: null }), money)).toBe("Peakhour Growth");
    expect(priceLine(plan({ currency: null }), money)).toBe("Peakhour Growth");
  });
});

describe("what it includes", () => {
  const n = (v: number) => v.toLocaleString("en-US");
  it("reads as one sentence", () => {
    expect(includesLine({ peaks: 25000, driveGb: 50, seats: 5 }, n)).toBe("Includes 25,000 Peaks a month, 50 GB of Drive and 5 team members");
    expect(includesLine({ peaks: 25000, driveGb: null, seats: 1 }, n)).toBe("Includes 25,000 Peaks a month and 1 team member");
    expect(includesLine({ peaks: null, driveGb: 50, seats: null }, n)).toBe("Includes 50 GB of Drive");
  });
  it("states only what the catalog states", () => {
    expect(includesLine({ peaks: null, driveGb: null, seats: null }, n)).toBeNull();
  });
  it("Peaks are shown to the nearest 5", () => {
    expect(nearest5(24998)).toBe(25000);
    expect(includesLine({ peaks: 12503, driveGb: null, seats: null }, n)).toBe("Includes 12,505 Peaks a month");
  });
});

describe("the renewal", () => {
  it("says when it renews, ends or bills", () => {
    expect(renewalText(plan(), date)).toBe("renews D(2027-01-01)");
    expect(renewalText(plan({ endsAt: "2027-02-01T00:00:00Z" }), date)).toBe("ends D(2027-02-01) and does not renew");
    expect(renewalText(plan({ cancelAtPeriodEnd: true }), date)).toBe("ends at the end of this period and does not renew");
    expect(renewalText(plan({ status: "trial", trialEndsAt: "2027-01-05T00:00:00Z" }), date)).toBe("billed from D(2027-01-05)");
    expect(renewalText(plan({ status: "none" }), date)).toBeNull();
    expect(renewalText(plan({ renewsAt: null }), date)).toBeNull();
  });
});

describe("the trial note", () => {
  const card = (p: Plan, over: Partial<Pick<SubscriptionCardView, "trialEndedAt" | "startedAt">> = {}) => ({ plan: p, trialEndedAt: null, startedAt: null, ...over });
  it("a trial running", () => {
    expect(trialNote(card(plan({ status: "trial", trialEndsAt: "2027-01-05T00:00:00Z" })), date)).toBe("Free trial ends on D(2027-01-05). Your subscription starts after it.");
  });
  it("a trial that ended before a subscription started", () => {
    expect(trialNote(card(plan(), { trialEndedAt: "2026-09-14T00:00:00Z", startedAt: "2026-09-15T00:00:00Z" }), date)).toBe("Free trial ended on D(2026-09-14). Your subscription started on D(2026-09-15).");
    expect(trialNote(card(plan(), { trialEndedAt: "2026-09-14T00:00:00Z" }), date)).toBe("Free trial ended on D(2026-09-14).");
  });
  it("a trial that ended with nothing after it", () => {
    expect(trialNote(card(plan({ status: "none", trialEndedAt: "2026-09-14T00:00:00Z" })), date)).toBe("Free trial ended on D(2026-09-14). You have no subscription now.");
  });
  it("no trial, no note", () => {
    expect(trialNote(card(plan()), date)).toBeNull();
  });
});

describe("the pill and the button", () => {
  it("name the state in a word", () => {
    expect(statusPill(plan())).toEqual({ label: "Active", tone: "ok" });
    expect(statusPill(plan({ status: "trial" }))).toEqual({ label: "Free trial", tone: "info" });
    expect(statusPill(plan({ status: "none" }))).toEqual({ label: "No subscription", tone: "crit" });
    expect(statusPill(plan({ endsAt: "2027-02-01T00:00:00Z" }))).toEqual({ label: "Ending", tone: "high" });
  });
  it("Change subscription only for an active one", () => {
    expect(changeLabel(plan())).toBe("Change subscription");
    expect(changeLabel(plan({ status: "trial" }))).toBe("Choose a subscription");
    expect(changeLabel(plan({ status: "none" }))).toBe("Choose a subscription");
  });
});

describe("the tax note", () => {
  it("is said only of tax that was charged", () => {
    expect(taxNote([{ tax: { name: "GST", ratePct: 18 } }, { tax: { name: "GST", ratePct: 18 } }])).toBe("Amounts include 18% GST.");
    expect(taxNote([{ tax: null }, { tax: null }])).toBeNull();
    expect(taxNote([])).toBeNull();
  });
  it("★a tax with no stored rate reads 'Amounts include GST.', never 'null% GST'", () => {
    expect(taxNote([{ tax: { name: "GST", ratePct: null } }])).toBe("Amounts include GST.");
    expect(taxNote([{ tax: { name: "GST", ratePct: null } }, { tax: { name: "GST", ratePct: 18 } }])).toMatch(/GST, 18% GST/);
  });
  it("lists the rates when they differ", () => {
    expect(taxNote([{ tax: { name: "GST", ratePct: 18 } }, { tax: { name: "VAT", ratePct: 20 } }, { tax: null }])).toMatch(/18% GST, 20% VAT/);
  });
});

describe("a date that cannot be shown is left out of the sentence", () => {
  const none = () => null;
  const card = (plan: object) => ({ plan: plan as never, trialEndedAt: null, startedAt: null });
  it("★the trial note never says 'ends on' with no date", () => {
    expect(trialNote(card({ status: "trial", trialEndsAt: "2027-01-01" }), none)).toBe("You are on the free trial. Your subscription starts after it.");
    expect(trialNote(card({ status: "trial", trialEndsAt: "2027-01-01" }), () => "1 Jan 2027")).toBe("Free trial ends on 1 Jan 2027. Your subscription starts after it.");
    expect(trialNote(card({ status: "active", trialEndedAt: "2026-12-01" }), none)).toBe("Your free trial has ended.");
  });
  it("★the renewal text drops the date, never 'until -'", () => {
    expect(renewalText({ status: "active", renewsAt: "2027-01-01" } as never, none)).toBeNull();
    expect(renewalText({ status: "active", endsAt: "2027-01-01" } as never, none)).toBe("ends at the end of this period and does not renew");
    expect(renewalText({ status: "trial", trialEndsAt: "2027-01-01" } as never, none)).toBe("billed after your trial");
  });
});

describe("an invoice's status", () => {
  it("Void only for a void invoice; an issued one is Paid when paid and To pay when not, never Void", () => {
    expect(invoiceStatus({ status: "void", paid: false })).toEqual({ label: "Void", tone: "crit" });
    expect(invoiceStatus({ status: "issued", paid: true })).toEqual({ label: "Paid", tone: "ok" });
    expect(invoiceStatus({ status: "issued", paid: false })).toEqual({ label: "To pay", tone: "med" });
    expect(invoiceStatus({ status: "issued" }).label).toBe("To pay");
  });
  it("a status it does not know is shown as it is", () => {
    expect(invoiceStatus({ status: "disputed", paid: false }).label).toBe("Disputed");
    expect(invoiceStatus({ status: "" }).label).toBe("Unknown");
  });
});

describe("money never throws", () => {
  const fmt = (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-IN", o).format(n);
  it("formats a real currency", () => {
    expect(safeMoney("1180.00", "INR", fmt)).toBe("\u20B91,180.00");
    expect(safeMoney(1180, "INR", fmt)).toBe("\u20B91,180.00");
    expect(safeMoney(0.5, "INR", fmt)).toBe("\u20B90.50");
  });
  it("falls back to the code and the amount for a currency Intl does not know, and to the bare number with none", () => {
    expect(safeMoney(12.5, "ZZZ", () => { throw new RangeError("bad currency"); })).toBe("ZZZ 12.50");
    expect(safeMoney(12.5, null, fmt)).toBe("12.50");
    expect(safeMoney(12.5, "rupees", fmt)).toBe("RUPEES 12.50");
    expect(safeMoney(null, "INR", fmt)).toBe("-");
    expect(safeMoney("n/a", "INR", fmt)).toBe("-");
  });
});
