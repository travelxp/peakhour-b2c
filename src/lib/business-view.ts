import type { AudienceProfile, EvidenceTier, Positioning } from "@/lib/api/audiences";
import { highestTier, mergeSources, topSource } from "@/lib/audience-profile-rules";
import { MARKET_TYPE_LABEL } from "@/lib/market-type-labels";
import { positioningRows, valueLabel } from "@/lib/positioning-ui";

/**
 * "Your business" (Growth › Campaigns › Audiences › Your business): what Peakhour believes about you, in two groups, each fact saying how
 * we know it, with the clashes and the gaps first in "Needs you". Pure, so every sentence is a test. The api is unchanged: the same
 * `GET /profile`, the same corrections, the same correctable-field list (a control is offered only for a field the server says it accepts).
 *
 * ★SAME FACTS, NONE DROPPED. What you sell holds the kind, trade, style, buying, place and stage; Who buys holds buyers, problems and people.
 * Price level, who signs and shopper age sit in Needs you while they are unknown, then join their group.
 * ★"A GUESS" IS WHAT THE OLD PAGE CALLED "WE INFERRED"; a stated fact is "You told us", a counted one "Measured".
 */

export type Group = "sell" | "buys";

export interface BusinessRow {
  field: string;
  group: Group;
  label: string;
  /** Empty = not known yet. */
  text: string;
  tier?: EvidenceTier;
  /** "Measured · your orders", "A guess", "You told us". Empty when there is nothing to say it of. */
  source: string;
  /** What the editor opens on (a slug for a listed value, a list for a list field). */
  current: string | string[];
  /** One line of what a measurement rests on, when the api sent one. */
  basis?: string;
  /** The winning source's own pointer ("your About page", "3 orders"), when the api sent one: where this fact was read from. */
  evidence?: string;
}

const MEASURED_FROM: Record<string, string> = {
  "classification.buyingPattern": "your orders",
  "classification.salesChannels": "your store and orders",
  "classification.priceTier": "your products",
};

export function sourceLine(tier: EvidenceTier | undefined, field: string): string {
  if (tier === "stated") return "You told us";
  if (tier === "inferred") return "A guess";
  if (tier === "observed") return `Measured · ${MEASURED_FROM[field] ?? "your data"}`;
  return "";
}

/** The fields that stay out of their group while unknown: they are asked in Needs you instead. */
export const ASKED_WHILE_UNKNOWN = ["classification.priceTier", "classification.shopper.ageBands", "decisionMakers"] as const;

const L: Record<string, string> = {
  "classification.subIndustry": "What you sell",
  "classification.industry": "Trade",
  "classification.styles": "Your style",
  "classification.buyingPattern": "How people buy",
  "classification.salesChannels": "Where you sell",
  "classification.regionalPresence": "Where you work",
  "classification.lifecycleStage": "Stage",
  "classification.priceTier": "Price level",
  "classification.marketType": "Who pays",
  "classification.shopper.genderLean": "Who shops",
  "classification.shopper.spendingPower": "What they spend",
  "classification.shopper.ageBands": "Shopper age",
  icp: "Companies",
  personas: "People inside them",
  decisionMakers: "Who signs off",
  painPoints: "What you solve",
};
export const businessFieldLabel = (field: string): string => L[field] ?? field;

const SELL = ["classification.subIndustry", "classification.industry", "classification.styles", "classification.buyingPattern", "classification.salesChannels", "classification.regionalPresence", "classification.lifecycleStage", "classification.priceTier"];
const BUYS = ["classification.marketType", "classification.shopper.genderLean", "classification.shopper.spendingPower", "classification.shopper.ageBands", "icp", "personas", "decisionMakers", "painPoints"];

/** What each editor opens on, exactly as the panel's editor has always taken it. */
function currentOf(field: string, p: AudienceProfile): string | string[] {
  const c = p.classification;
  switch (field) {
    case "classification.industry": return c.industry?.value ?? "";
    case "classification.subIndustry": return c.subIndustry?.value ?? "";
    case "classification.marketType": return c.marketType?.value ?? "";
    case "classification.lifecycleStage": return c.lifecycleStage?.value ?? "";
    case "classification.regionalPresence": return (c.regionalPresence ?? []).map((r) => r.value).join(", ");
    case "classification.styles": return (c.styles ?? []).map((x) => x.value);
    case "classification.priceTier": return c.priceTier?.value ?? "";
    case "classification.buyingPattern": return c.buyingPattern?.value ?? "";
    case "classification.salesChannels": return (c.salesChannels ?? []).map((x) => x.value);
    case "classification.shopper.ageBands": return (c.shopper?.ageBands ?? []).map((x) => x.value);
    case "classification.shopper.genderLean": return c.shopper?.genderLean?.value ?? "";
    case "classification.shopper.spendingPower": return c.shopper?.spendingPower?.value ?? "";
    case "icp": return p.icp.map((i) => i.label);
    case "personas": return p.personas.map((x) => x.label);
    case "decisionMakers": return p.decisionMakers.map((d) => d.titleFamily);
    case "painPoints": return p.painPoints.map((x) => x.statement);
    default: return "";
  }
}

const BEST: EvidenceTier[] = ["stated", "observed", "inferred"];
const bestTier = (tiers: EvidenceTier[]): EvidenceTier | undefined => BEST.find((t) => tiers.includes(t));

export function businessRows(profile: AudienceProfile, positioning: Positioning | undefined, basisFor: (field: string) => string | undefined = () => undefined): BusinessRow[] {
  const c = profile.classification;
  const pos = new Map((positioning ? positioningRows(positioning) : []).map((r) => [r.field, r]));
  const make = (field: string, text: string, tier: EvidenceTier | undefined, evidence?: string): BusinessRow => ({
    field,
    group: SELL.includes(field) ? "sell" : "buys",
    label: businessFieldLabel(field),
    text,
    ...(tier ? { tier } : {}),
    source: text ? sourceLine(tier, field) : "",
    current: currentOf(field, profile),
    ...(basisFor(field) ? { basis: basisFor(field) } : {}),
    ...(text && evidence ? { evidence } : {}),
  });
  const fromPos = (field: string): BusinessRow => {
    const r = pos.get(field);
    return make(field, r?.values.map((v) => v.text).join(", ") ?? "", bestTier(r?.values.map((v) => v.tier) ?? []));
  };
  const claim = (field: string, v: { value: string; sources?: Parameters<typeof highestTier>[0] } | undefined, text = v?.value ?? "") => make(field, text, highestTier(v?.sources), topSource(v?.sources)?.detail);
  const list = (field: string, items: Array<{ text: string; sources?: Parameters<typeof highestTier>[0] }>) =>
    make(field, items.map((i) => i.text).join(", "), highestTier(mergeSources(items.map((i) => i.sources))), topSource(mergeSources(items.map((i) => i.sources)))?.detail);

  const byField: Record<string, BusinessRow> = {
    "classification.subIndustry": positioning ? fromPos("classification.subIndustry") : claim("classification.subIndustry", c.subIndustry),
    "classification.industry": claim("classification.industry", c.industry),
    "classification.styles": positioning ? fromPos("classification.styles") : make("classification.styles", "", undefined),
    "classification.buyingPattern": positioning ? fromPos("classification.buyingPattern") : make("classification.buyingPattern", "", undefined),
    "classification.salesChannels": positioning ? fromPos("classification.salesChannels") : make("classification.salesChannels", "", undefined),
    "classification.regionalPresence": list("classification.regionalPresence", (c.regionalPresence ?? []).map((r) => ({ text: r.value, sources: r.sources }))),
    "classification.lifecycleStage": claim("classification.lifecycleStage", c.lifecycleStage),
    "classification.priceTier": positioning ? fromPos("classification.priceTier") : make("classification.priceTier", "", undefined),
    "classification.marketType": claim("classification.marketType", c.marketType, c.marketType ? (MARKET_TYPE_LABEL[c.marketType.value] ?? c.marketType.value) : ""),
    "classification.shopper.genderLean": positioning ? fromPos("classification.shopper.genderLean") : make("classification.shopper.genderLean", "", undefined),
    "classification.shopper.spendingPower": positioning ? fromPos("classification.shopper.spendingPower") : make("classification.shopper.spendingPower", "", undefined),
    "classification.shopper.ageBands": positioning ? fromPos("classification.shopper.ageBands") : make("classification.shopper.ageBands", "", undefined),
    icp: list("icp", profile.icp.map((i) => ({ text: i.label, sources: i.sources }))),
    personas: list("personas", profile.personas.map((x) => ({ text: x.label, sources: x.sources }))),
    decisionMakers: list("decisionMakers", profile.decisionMakers.map((d) => ({ text: d.titleFamily, sources: d.sources }))),
    painPoints: list("painPoints", profile.painPoints.map((x) => ({ text: x.statement, sources: x.sources }))),
  };
  return [...SELL, ...BUYS].map((f) => byField[f]!);
}

/** The rows a group shows: every fact, except the three asked in Needs you while they are unknown. */
export function groupRows(rows: BusinessRow[], group: Group): BusinessRow[] {
  return rows.filter((r) => r.group === group && !(r.text === "" && (ASKED_WHILE_UNKNOWN as readonly string[]).includes(r.field)));
}

// ── Needs you ────────────────────────────────────────────────────────────

export interface NeedItem {
  key: string;
  kind: "clash" | "gap";
  question: string;
  detail: string;
  /** The field the buttons act on. */
  field: string;
  /** A clash on one value: the value "Change to" writes. */
  observed?: string;
  stated?: string;
  /** The same two values in the merchant's words, for the buttons and the sentence ("Business to consumers", not "b2c"). */
  observedLabel?: string;
  statedLabel?: string;
  /** A clash on a list: what "Add" writes (the list as it stands plus the observed ones). */
  addList?: string[];
  /** A clash one press cannot settle (a list we cannot overwrite, a field the server will not correct): shown with its note, no buttons. */
  readOnly?: boolean;
}

/** Each fact asks in its own words. */
const QUESTION: Record<string, string> = {
  "classification.subIndustry": "What do you mainly sell?",
  "classification.industry": "Which trade are you?",
  "classification.styles": "Which style fits you?",
  "classification.buyingPattern": "How do people mostly buy?",
  "classification.salesChannels": "Where do you sell?",
  "classification.regionalPresence": "Where do you work?",
  "classification.lifecycleStage": "Which stage are you at?",
  "classification.priceTier": "Which price level are you?",
  "classification.marketType": "Who pays you?",
  "classification.shopper.genderLean": "Who mostly shops with you?",
  "classification.shopper.spendingPower": "How much do your shoppers spend?",
  "classification.shopper.ageBands": "How old are most of your shoppers?",
  icp: "Which companies do you sell to?",
  personas: "Who else do you write for?",
  decisionMakers: "Who signs off a company order?",
  painPoints: "What problems do you solve?",
};
/** The fields that hold a list: "Change to" writes one value, so it can never settle a clash on these. */
const LIST_FIELDS = new Set(["classification.styles", "classification.salesChannels", "classification.regionalPresence", "classification.shopper.ageBands", "icp", "personas", "decisionMakers", "painPoints"]);

/** A value as the merchant would say it: a slug through its field's words, a list one by one. */
export function businessValueLabel(field: string, value: string): string {
  const one = (v: string) => (field === "classification.marketType" ? (MARKET_TYPE_LABEL[v] ?? v) : valueLabel(field, v));
  return value.split(",").map((v) => one(v.trim())).join(", ");
}

const GAPS: Array<{ field: string; question: string; detail: string }> = [
  { field: "classification.priceTier", question: "Which price level are you?", detail: "Not known yet. It decides how bold the offers and the words can be." },
  { field: "decisionMakers", question: "Who signs off a company order?", detail: "Not known yet. It helps LinkedIn ads reach the right person." },
  { field: "classification.shopper.ageBands", question: "How old are most of your shoppers?", detail: "Not known yet" },
];

/**
 * What needs the person: first each clash the api found (one press settles it), then each fact we do not know, ONLY for a field the server
 * accepts a correction for (`correctable`), so a button is never a dead control. `kept` are clashes the person already answered "keep"
 * to, by the exact pair of values: the clash returns the day either side changes.
 */
export function needsYou(profile: AudienceProfile, rows: BusinessRow[], correctable: ReadonlySet<string>, kept: ReadonlySet<string>): NeedItem[] {
  const out: NeedItem[] = [];
  for (const c of profile.conflicts ?? []) {
    const key = clashKey(c);
    if (kept.has(key)) continue;
    const label = businessFieldLabel(c.field).toLowerCase();
    const question = QUESTION[c.field] ?? `Which ${label} are you?`;
    const stated = c.statedValue ? businessValueLabel(c.field, c.statedValue) : undefined;
    const observed = c.observedValue ? businessValueLabel(c.field, c.observedValue) : undefined;
    const said = stated && observed ? `You told us ${stated}. Your content says ${observed}.` : (c.note ?? "Your content and what you told us do not agree.");
    // ★A CLASH IS NEVER DROPPED: one we cannot settle in a press is shown with its note and no buttons, so it can still be read.
    const readOnly = (detail: string): NeedItem => ({ key, kind: "clash", question, detail: c.note && !detail.includes(c.note) ? `${detail} ${c.note}` : detail, field: c.field, readOnly: true });
    if (c.field === "personas" && c.observedValue) {
      const observedList = c.observedValue.split(",").map((s) => s.trim()).filter(Boolean);
      const have = profile.personas.map((p) => p.label);
      const missing = observedList.filter((o) => !have.some((h) => h.toLowerCase() === o.toLowerCase()));
      if (missing.length === 0 || !correctable.has(c.field)) {
        out.push(readOnly(`You listed ${c.statedValue ?? "your people"}. Your content also speaks to ${observedList.join(", ")}.`));
        continue;
      }
      out.push({ key, kind: "clash", question, detail: `You listed ${c.statedValue ?? "your people"}. Your content also speaks to ${missing.join(", ")}.`, field: c.field, addList: [...have, ...missing] });
      continue;
    }
    if (c.statedValue && c.observedValue && correctable.has(c.field) && !LIST_FIELDS.has(c.field)) {
      out.push({ key, kind: "clash", question, detail: said, field: c.field, observed: c.observedValue, stated: c.statedValue, observedLabel: observed, statedLabel: stated });
      continue;
    }
    out.push(readOnly(said));
  }
  for (const g of GAPS) {
    const row = rows.find((r) => r.field === g.field);
    if (row && row.text === "" && correctable.has(g.field)) out.push({ key: `gap:${g.field}`, kind: "gap", question: g.question, detail: g.detail, field: g.field });
  }
  return out;
}

export const clashKey = (c: { field: string; statedValue?: string; observedValue?: string }): string => `clash:${c.field}:${c.statedValue ?? ""}:${c.observedValue ?? ""}`;

export function needsCount(items: NeedItem[]): string {
  const clashes = items.filter((i) => i.kind === "clash").length;
  const gaps = items.length - clashes;
  return [clashes > 0 ? `${clashes} to settle` : "", gaps > 0 ? `${gaps} not known` : ""].filter(Boolean).join(" · ");
}
