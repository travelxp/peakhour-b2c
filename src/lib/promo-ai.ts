/**
 * Promo messages, the smart parts (PROMOAI): the api answers (`/v1/commerce/promo/*`) and the sentences built from them.
 * Every figure is the api's: reach, expected orders, read times and prices are never worked out here. What lives here is wording and the one rule the page checks itself
 * before it asks the api (the sending hours), so it can be tested alone.
 */

export type PromoKind = "holiday" | "back_in_stock" | "slow_stock" | "past_winner" | "win_back" | "own";
export type StarterKind = "order_by_date" | "product_news" | "offer_end_date" | "we_miss_you";

export interface PromoAudienceRule {
  kind: string;
  days?: number;
  sourceProductId?: string;
  collectionId?: string;
}

export interface SuggestionItem {
  id: string;
  kind: PromoKind;
  angle: "news" | "discount" | "deadline" | "win_back";
  starter: StarterKind;
  source: "weekly" | "more_ideas";
  title: string;
  reason: string;
  audience: PromoAudienceRule;
  /** What the suggestion is about (an event, a product, the offer's id). */
  about?: Record<string, unknown>;
  suggestedAt: string;
  /** null when the group could not be counted just now. */
  reach: number | null;
  expected: { low: number; high: number } | null;
  /** What to say where the range would be. */
  expectedText: string;
  written?: { templateName: string; language: string; bodyParams: string[] } | null;
}

export interface StarterStatus {
  kind: StarterKind;
  label: string;
  name: string;
  language: string;
  slots: number;
  /** Meta's status for it (APPROVED, PENDING, REJECTED...), null when Meta has none or WhatsApp is not connected. */
  status: string | null;
  /** Why Meta refused it, in Meta's words, when it did and said. */
  reason?: string | null;
}

export interface SuggestionsAnswer {
  weekKey: string | null;
  /** The store's own time zone. null with needsZone: Peakhour does not know it, so it picks no hour and writes no dates. */
  zone: string | null;
  needsZone?: boolean;
  /** The next holiday whose ideas have not opened yet (from the store's own holiday table), or null. */
  next: { name: string; date: string; opensOn: string; daysUntil: number } | null;
  items: SuggestionItem[];
  lastRun: { weekKey: string; at: string; heldBack: boolean; reason?: string } | null;
  moreAvailable: boolean;
  enabled: boolean;
  /** The weekly suggestions switch. */
  suggestions: boolean;
  window: { startHour: number; endHour: number };
  windowLabel: string;
  frequencyCap: { max: number; perDays: number };
  starters: StarterStatus[];
  startersApproved: number;
  prices: { use: number | null; more: number | null };
}

export interface ReadBand {
  from: number;
  to: number;
  reads: number;
  pct: number;
}

export interface PromoPreviewAnswer {
  zone: string;
  window: { startHour: number; endHour: number };
  windowLabel: string;
  groups: Array<{ rule: PromoAudienceRule; reach: number; failedLeftOut: number; leftOut: number | null; tooLarge: boolean; expected: { low: number; high: number } | null; expectedText: string }>;
  clash: { overLimit: number; cartReminder: number; freeAt: string | null; reach: number; otherPromos: Array<{ name: string; at: string }> };
  estimate: { value: { currency: string; totalMinor: number } | null; line: string };
  readTimes: { total: number; inWindowReads: number; bands: ReadBand[]; best: ReadBand | null; suggestedHour: number; basis: "reads" | "default"; suggestedLabel: string; reads: number };
  suggestedAt: string;
  sendAt: { requested: string; effective: string; waits: boolean; opensAt: string | null };
}

export interface LearningAnswer {
  promos: number;
  messages: number;
  lessons: Array<{ key: string; title: string; text: string; effect: string; tone: "learned" | "ok" | "warn" | "left_out" }>;
}

export interface UsedAnswer {
  suggestionId: string;
  name: string;
  templateName: string;
  language: string;
  bodyParams: string[];
  audience: PromoAudienceRule;
  promo: { suggestionId: string; kind: string; angle: string; sendHour: number };
  suggestedAt: string;
  /** The store-local hour of the suggested time (what the create validates the promo with). */
  sendHour: number;
  /** The offer the promo is about: the create runs its live check on it. */
  offerCampaignId?: string;
  alreadyWritten: boolean;
}

/** The tag a broadcast carries so the learning card can compare promos. */
export interface PromoTag {
  suggestionId?: string;
  kind: PromoKind;
  angle: "news" | "discount" | "deadline" | "win_back";
  sendHour: number;
}

/** The groups shown beside the chosen one, so the merchant can compare reach and expected orders: up to three, never the chosen kind again. */
export function alternativeGroups(chosen: PromoAudienceRule): PromoAudienceRule[] {
  const all: PromoAudienceRule[] = [{ kind: "all_opted_in" }, { kind: "purchased_recent", days: 180 }, { kind: "lapsed_buyers", days: 180 }];
  return all.filter((a) => a.kind !== chosen.kind).slice(0, 3);
}

/** "Next: Pongal (14 Jan). Ideas for it open on 31 Dec." */
export function nextLine(n: SuggestionsAnswer["next"], format: (ymd: string) => string): string {
  return n ? `Next: ${n.name} (${format(n.date)}). Ideas for it open on ${format(n.opensOn)}.` : "";
}

export const NOT_ENOUGH_HISTORY = "Not enough history yet to estimate orders";

/** "13 to 20", or the api's own words when the history is too thin. Never a number the api did not give. */
export function expectedLine(e: { low: number; high: number } | null, text: string): string {
  if (!e) return text || NOT_ENOUGH_HISTORY;
  return e.low === e.high ? String(e.low) : `${e.low} to ${e.high}`;
}

/** 9 -> "9 am", 12 -> "12 pm", 21 -> "9 pm". */
export function hourLabel(h: number): string {
  const whole = Math.floor(h);
  const half = h - whole >= 0.5 ? ":30" : "";
  const n = whole % 12 === 0 ? 12 : whole % 12;
  return `${n}${half} ${whole < 12 || whole === 24 ? "am" : "pm"}`;
}

export const WINDOW_EARLIEST = 8;
export const WINDOW_LATEST = 22;
export const WINDOW_MIN_HOURS = 2;

/** The sending hours check the api also makes (checked here so the merchant is told before pressing Save). */
export function windowProblem(startHour: number, endHour: number): string | null {
  if (!Number.isInteger(startHour) || !Number.isInteger(endHour)) return "Choose whole hours.";
  if (startHour < WINDOW_EARLIEST || endHour > WINDOW_LATEST) return `Promos can go out between ${hourLabel(WINDOW_EARLIEST)} and ${hourLabel(WINDOW_LATEST)} only.`;
  if (endHour - startHour < WINDOW_MIN_HOURS) return `Leave at least ${WINDOW_MIN_HOURS} hours between the start and the end.`;
  return null;
}

/** Bar widths for the read-time chart: the busiest band is full, the others in proportion. */
export function barWidths(bands: ReadonlyArray<{ pct: number }>): number[] {
  const top = Math.max(0, ...bands.map((b) => b.pct));
  return bands.map((b) => (top <= 0 ? 0 : Math.round((b.pct / top) * 100)));
}

export function bandLabel(b: { from: number; to: number }): string {
  return `${hourLabel(b.from)} to ${hourLabel(b.to)}`;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The clash headline: who is left out, and why, in the merchant's words. Empty when nobody is. */
export function clashHeadline(c: { overLimit: number; cartReminder: number }, perDays: number): string {
  const parts: string[] = [];
  if (c.cartReminder > 0) parts.push(`${c.cartReminder} ${plural(c.cartReminder, "shopper has", "shoppers have")} a cart reminder waiting. Cart reminders always come first, so they are left out.`);
  if (c.overLimit > 0) parts.push(`${c.overLimit} ${plural(c.overLimit, "shopper has", "shoppers have")} already had a message in the last ${perDays} ${plural(perDays, "day", "days")}, your limit, so they are left out.`);
  return parts.join(" ");
}

/** The tag for a broadcast written from a suggestion, or for a promo the merchant wrote ("own"). The send hour is the store-time hour of the chosen time. */
export function promoTag(args: { suggestion: Pick<SuggestionItem, "id" | "kind" | "angle"> | null; sendHour: number }): PromoTag {
  return args.suggestion
    ? { suggestionId: args.suggestion.id, kind: args.suggestion.kind === "own" ? "own" : args.suggestion.kind, angle: args.suggestion.angle, sendHour: args.sendHour }
    : { kind: "own", angle: "news", sendHour: args.sendHour };
}

/** The hour of day in the store's zone of an ISO time (whole hour, for the tag). */
export function hourInZone(iso: string, zone: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  try {
    const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: zone }).format(d);
    return Number(h) % 24;
  } catch {
    return d.getUTCHours();
  }
}

/** Where the starter status stands, in words. */
export function starterStateLabel(status: string | null): { label: string; tone: "ok" | "wait" | "bad" | "none" } {
  switch ((status ?? "").toUpperCase()) {
    case "APPROVED":
      return { label: "Approved by Meta", tone: "ok" };
    case "PENDING":
    case "IN_APPEAL":
      return { label: "Waiting for Meta", tone: "wait" };
    case "REJECTED":
    case "DISABLED":
    case "PAUSED":
      return { label: "Meta did not approve it", tone: "bad" };
    default:
      return { label: "Not sent to Meta yet", tone: "none" };
  }
}

/** "4 of 4 approved by Meta". */
export function startersLine(starters: ReadonlyArray<Pick<StarterStatus, "status">>): string {
  const ok = starters.filter((s) => (s.status ?? "").toUpperCase() === "APPROVED").length;
  return `${ok} of ${starters.length} approved by Meta`;
}
