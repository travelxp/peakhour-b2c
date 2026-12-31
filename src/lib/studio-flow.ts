import { onlineManager } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { NO_PLAN_COPY } from "@/lib/no-plan";
import { formatPeaks } from "@/lib/pricing";
import { shownPeaksUp } from "@/lib/studio-peaks";
import { STUDIO_COPY } from "@/lib/studio-copy";
import type { KitColor } from "@/lib/api/brand-kit";
import type {
  CreativeView,
  FinalRow,
  PreviewCount,
  PreviewView,
  PressQuote,
  ProductImage,
  ShortlistItem,
  Swatch,
  WordsSent,
} from "@/lib/api/creative-studio";
import { PREVIEW_COUNTS } from "@/lib/api/creative-studio";

/**
 * Pure helpers for the creative flow (UX spec L2 brief, L3 previews, L4 shortlist and finals). No React, no fetching: tested directly.
 * Merchant words come from `studio-copy.ts`; this file only picks which sentence and fills in its figures.
 */

export const MAX_BRIEF_PRODUCTS = 3;
/** The most products one batch takes (api `MAX_BATCH_PRODUCTS`). */
export const MAX_BATCH_PRODUCTS = 60;
export const LINE_MAX = 140;
/** The most a merchant can say about what the picture shows (api `brief.scene`). */
export const SCENE_MAX = 280;
/** The most finals one press makes (api `MAX_FINALS_PER_PRESS`). */
export const MAX_FINALS_PER_PRESS = 24;
/** The headline, offer and button limits of the wording fields (spec S8). */
export const WORDING_MAX = { headline: 60, offer: 40, cta: 24 } as const;

export const STUDIO_PATHS = {
  home: "/dashboard/studio",
  /** The four-step Make page; the home address is the simple one. */
  advanced: "/dashboard/studio/advanced",
  /** The Edit screen of one designed ad, on the simple page. */
  editAd: (creativeId: string, previewId: string) => `/dashboard/studio?edit=${encodeURIComponent(creativeId)}&ad=${encodeURIComponent(previewId)}`,
  shortlist: "/dashboard/studio/shortlist",
  creative: (id: string) => `/dashboard/studio/c/${encodeURIComponent(id)}`,
  batch: (id: string) => `/dashboard/studio/batches/${encodeURIComponent(id)}`,
  buyPeaks: "/dashboard/peaks",
  brandKit: "/dashboard/drive?tab=brand",
  library: "/dashboard/studio/library",
} as const;

// ── Errors: one function for every charged or changing call (spec 4.2) ────────────────────────────────────────

export type RefusalAction = "choose_plan" | "add_peaks" | "see_progress" | "retry" | "new_plan" | "requote";

export interface StudioRefusal {
  code: string;
  /** "not_released" is the designed coming-soon state, never a toast and never an error. */
  tone: "not_released" | "error";
  /** One plain sentence. Every one of these says nothing was charged where that is the case. */
  text: string;
  action?: RefusalAction;
  /** CREDITS_EXHAUSTED only: what is needed and what the merchant has, so "Make {k} instead" can be offered. */
  need?: number;
  left?: number;
  /** The product ids a PHOTO_MISSING refusal is about. */
  productIds?: string[];
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Refusals the api sends with a 5xx status after making sure nothing was charged. */
const TYPED_NOT_STARTED = new Set(["REQUEST_NOT_READ", "STUDIO_BUSY", "ACTION_NOT_PRICED", "LOCK_UNAVAILABLE", "CREDITS_CHECK_FAILED", "NOT_PRICED"]);

/** The call got no answer from the api itself (a dropped connection, a gateway page, a server error): what it asked for may still have happened. */
export const gotNoAnswer = (error: unknown): boolean =>
  !(error instanceof ApiError) || (!TYPED_NOT_STARTED.has(error.code) && (error.code === "PARSE_ERROR" || error.status === 0 || error.status === 408 || error.status >= 500));

/** ★RIGHT BEFORE ANYTHING IS BOUGHT: offline nothing is sent, so it is refused as not charged, never parked or left unanswered. */
export function assertOnline(): void {
  if (!onlineManager.isOnline()) throw new ApiError("OFFLINE", "You're offline.", 400);
}

/** A paid press that got no answer: said as such, and it can be tried again. */
export const NO_ANSWER: StudioRefusal = { code: "NETWORK", tone: "error", text: STUDIO_COPY.refusal.noAnswer, action: "retry" };

/** The ad the api says is already being made, of the ones pressed. */
export const runningIn = (error: unknown, pressed: string[]): string | undefined => {
  if (!(error instanceof ApiError) || error.code !== "ACT_ALREADY_RUNNING") return undefined;
  const id = (error.details as { previewId?: unknown } | undefined)?.previewId;
  return typeof id === "string" && pressed.includes(id) ? id : pressed.length === 1 ? pressed[0] : undefined;
};

/** The ads pressed that the api refused because their final has ended. The first is the one its code and sentence are about. */
export const endedIds = (error: unknown, pressed: string[]): string[] => {
  if (!(error instanceof ApiError) || !/^FINAL_(EXISTS|BLOCKED|FAILED)$/.test(error.code)) return [];
  const d = (error.details ?? {}) as { previewId?: unknown; previewIds?: unknown };
  const ids = [d.previewId, ...(Array.isArray(d.previewIds) ? d.previewIds : [])];
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && pressed.includes(id)))];
};

/**
 * What a refused or failed call says. Unknown failures say "Something went wrong. You weren't charged." and offer Try again.
 * `what` names the thing for the not-available sentence: "Making previews".
 */
export function studioRefusal(error: unknown, what = "That", words = false): StudioRefusal {
  const C = STUDIO_COPY.refusal;
  if (!(error instanceof ApiError)) return { code: "NETWORK", tone: "error", text: C.wentWrong, action: "retry" };
  const details = (error.details ?? {}) as Record<string, unknown>;
  switch (error.code) {
    case "CREATIVE_NOT_RELEASED":
      return { code: error.code, tone: "not_released", text: C.notAvailable(what) };
    case "CREDITS_EXHAUSTED": {
      const need = num(details.needed);
      const left = num(details.remaining);
      return {
        code: error.code,
        tone: "error",
        text: need !== undefined && left !== undefined ? C.creditsShort(shownPeaksUp(need), formatPeaks(Math.max(0, left))) : error.message,
        action: "add_peaks",
        ...(need !== undefined ? { need } : {}),
        ...(left !== undefined ? { left } : {}),
      };
    }
    case "PLAN_INACTIVE":
      return { code: error.code, tone: "error", text: NO_PLAN_COPY, action: "choose_plan" };
    case "ACT_ALREADY_RUNNING":
    case "DUPLICATE_REQUEST":
      return { code: error.code, tone: "error", text: C.alreadyRunning, action: "see_progress" };
    case "QUOTE_NOT_HONOURED":
      return { code: error.code, tone: "error", text: C.priceChangedNoFigure, action: "requote" };
    case "SCRIPT_NOT_SUPPORTED":
      return { code: error.code, tone: "error", text: C.scriptNotSupported };
    case "FORBIDDEN":
      return { code: error.code, tone: "error", text: C.askAnEditor };
    case "STUDIO_CAP_REACHED": {
      const cap = num(details.cap);
      return { code: error.code, tone: "error", text: cap !== undefined ? C.capReached(formatPeaks(cap)) : error.message };
    }
    case "BRIEF_LOCKED":
      return { code: error.code, tone: "error", text: C.briefLocked, action: "new_plan" };
    case "TOO_MANY_PREVIEWS":
      return { code: error.code, tone: "error", text: C.tooManyPreviews, action: "new_plan" };
    case "WORDS_ONLY":
      return { code: error.code, tone: "error", text: C.wordsOnly };
    case "PHOTO_MISSING":
      return {
        code: error.code,
        tone: "error",
        text: error.message,
        ...(Array.isArray(details.productIds) ? { productIds: details.productIds.filter((x): x is string => typeof x === "string") } : {}),
      };
    case "NOT_APPROVED":
      return { code: error.code, tone: "error", text: C.notApproved };
    case "VERSION_CONFLICT":
    case "STATE_CONFLICT":
      return { code: error.code, tone: "error", text: C.conflict };
    case "TEXT_DOES_NOT_FIT":
      return { code: error.code, tone: "error", text: C.textDoesNotFit };
    case "FONT_MISSING_GLYPH":
      return { code: error.code, tone: "error", text: C.fontMissingGlyph };
    case "REQUEST_NOT_READ":
    case "STUDIO_BUSY":
    case "ACTION_NOT_PRICED":
    case "LOCK_UNAVAILABLE":
    case "CREDITS_CHECK_FAILED":
    case "NOT_PRICED":
    case "PEAKS_BUSY":
      return { code: error.code, tone: "error", text: error.message, action: "retry" };
    // The api's own words for a change it cannot make: each is a plain sentence written for the merchant ("There's no shorter wording. Type your own.").
    case "TEXT_EMPTY":
    case "LAYER_MISSING":
    case "LAYER_LOCKED":
    case "OPTION_MISSING":
    case "NO_OTHER_OPTION":
    case "NOTHING_SHORTER":
    case "NOTHING_LONGER":
    case "COLOUR_UNKNOWN":
    case "PRODUCT_NOT_IN_BRIEF":
    case "NOTHING_TO_UNDO":
    case "CUTOUT_MISSING":
    case "NEEDS_EXTEND":
    case "RENDER_FAILED":
    // A final that has ended: the api says which way, and that nothing was charged.
    case "FINAL_EXISTS":
    case "FINAL_BLOCKED":
    case "FINAL_FAILED":
    // Designed ads.
    case "NOT_FOR_DESIGNED":
    case "NOT_FOR_THIS_PICTURE":
    case "NOT_DESIGNED":
    case "NOT_OPEN":
    case "ALREADY_OPEN":
    case "NO_PRODUCT":
    case "OPEN_FAILED":
    case "AD_WORDS_TOO_LONG":
    case "OFFER_NOT_IN_PLAN":
    case "AVOIDED_WORD":
    case "CLAIM_NOT_ALLOWED":
      return { code: error.code, tone: "error", text: error.message };
    case "VALIDATION_ERROR":
      // The plan says nothing yet: the screen's own words, in the kind the merchant is making.
      if (details.reason === "BRIEF_EMPTY") return { code: "BRIEF_EMPTY", tone: "error", text: words ? STUDIO_COPY.brief.needsLine : STUDIO_COPY.brief.needsScene };
      return { code: error.code, tone: "error", text: error.message };
    default:
      return { code: error.code, tone: "error", text: C.wentWrong, action: "retry" };
  }
}


/** A typed change is answered in the request. ★An answer that never arrived may still have been read and charged, so that failure must not say "You weren't charged". */
export function typedRefusal(error: unknown): StudioRefusal {
  const r = studioRefusal(error, "Typing a change");
  return r.action === "retry" && gotNoAnswer(error) ? { code: r.code, tone: "error", text: STUDIO_COPY.tweak.say.lost } : r;
}

/** True for the one refusal that means "this use case is switched off": the screen falls into its coming-soon state, with no toast. */
export const isNotReleased = (e: unknown): boolean => e instanceof ApiError && e.code === "CREATIVE_NOT_RELEASED";

/**
 * After CREDITS_EXHAUSTED: how many units the balance still covers, fewer than wanted, so the sheet can offer "Make {k} instead" (U11).
 * Undefined when it covers none, or the sum cannot be worked out. `unitPeaks` is the per-unit price from the quote the merchant saw.
 */
export function affordableUnits(left: number | undefined, unitPeaks: number | undefined, wanted: number, fixedPeaks = 0): number | undefined {
  if (left === undefined || unitPeaks === undefined || !(unitPeaks > 0)) return undefined;
  // `fixedPeaks` is what the press costs whatever the count (the product cut-out on a first press).
  const k = Math.min(wanted - 1, Math.floor((left - fixedPeaks) / unitPeaks));
  return k >= 1 ? k : undefined;
}

/** The kind a plan carries when it was started from a Content Plan idea (the api links the two by it). */
export const PLAN_IDEA_KIND = "plan";

/** What a plan starts with from a Content Plan idea: its summary, or its title, cut to what a plan's line holds. */
export function planIdeaLine(idea: { title: string; summary: string }): string {
  return planIdeaWords(idea, LINE_MAX);
}

/** What "What should the picture show?" starts with from a Content Plan idea: the same words, cut to what a description holds. The approved Make page fills it in from the idea. */
export function planIdeaScene(idea: { title: string; summary: string }): string {
  return planIdeaWords(idea, SCENE_MAX);
}

function planIdeaWords(idea: { title: string; summary: string }, max: number): string {
  const text = (idea.summary.trim() || idea.title).replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/**
 * The counts the plan offers: 2, 4 or 6 previews (the prototype's choice; the api takes 2 to 6), or 3 or 4 options for words only. A count the plan already holds that is
 * not among them (a plan saved earlier) is kept in the list so the choice on screen is never blank.
 */
export function countChoices(current: PreviewCount, words: boolean): PreviewCount[] {
  const base: PreviewCount[] = words ? [3, 4] : [...PREVIEW_COUNTS];
  return base.includes(current) ? base : [...base, current].sort((a, b) => a - b);
}

/** The largest offered count the balance still covers after a refusal (`affordableUnits` says how many previews it covers), or undefined when it covers fewer than two. */
export function affordableCount(covered: number | undefined): PreviewCount | undefined {
  if (covered === undefined) return undefined;
  return [...PREVIEW_COUNTS].reverse().find((c) => c <= covered);
}

// ── The quote of a press (UX spec 4.1) ──────────────────────────────────────────────────────────────────────

/** Clock slack: a receipt this close to its end is treated as lapsed, as `deriveQuoteState` does for the Peaks quote. */
const RECEIPT_SKEW_MS = 30_000;

export interface PressQuoteState {
  quote: PressQuote | undefined;
  loading: boolean;
  /** Asked, and could not be priced. Distinct from loading, and from notReleased. */
  unavailable: boolean;
  /** The api said the use case is switched off: show the coming-soon state, never a figure. */
  notReleased: boolean;
}

/**
 * The states of a press quote, from react-query's flags. A receipt that has (nearly) lapsed is withheld, never handed out: sending a dead
 * one fails the act with 409 where sending none would charge the live rate. A quote in hand beats a background refetch.
 */
export function derivePressQuote(input: {
  enabled: boolean;
  isFetching: boolean;
  data: PressQuote | undefined;
  error: unknown;
  now: number;
}): PressQuoteState {
  const lapsed = !!input.data && [input.data.main, input.data.cutout].some((q) => q && q.expiresAt - RECEIPT_SKEW_MS <= input.now);
  const quote = lapsed ? undefined : input.data;
  const notReleased = input.enabled && isNotReleased(input.error);
  return {
    quote,
    loading: input.enabled && input.isFetching && !quote && !notReleased,
    unavailable: input.enabled && !input.isFetching && !quote && !notReleased,
    notReleased,
  };
}

/** The receipts to send with the click, only while they are live (never a lapsed one). */
export function receiptsOf(quote: PressQuote | undefined): { main?: string; cutout?: string } {
  if (!quote) return {};
  return { main: quote.main.token, ...(quote.cutout ? { cutout: quote.cutout.token } : {}) };
}

// ── Polling (spec 4.4) ───────────────────────────────────────────────────────────────────────────────────────

/** True while anything on the creative is still being made. */
export function isWorking(v: CreativeView | undefined): boolean {
  if (!v) return false;
  if (v.status === "making_previews") return true;
  if (v.jobs.length > 0) return true;
  if (v.previews.some((p) => p.state === "rendering" || p.state === "finalizing")) return true;
  if (v.finals.some((f) => f.state === "queued" || f.state === "making" || f.state === "checking")) return true;
  return v.versions.some((x) => x.state === "extending");
}

/** Every 1.5 s for the first 30 s of work, then every 4 s; false (stop) when nothing is being made. `elapsedMs` is since the work began. */
export function pollInterval(v: CreativeView | undefined, elapsedMs: number): number | false {
  if (!isWorking(v)) return false;
  return elapsedMs < 30_000 ? 1500 : 4000;
}

export type CreativePhase = "making" | "failed" | "all_dropped" | "ready" | "brief";

/** What the creative page is showing, from its status. */
export function creativePhase(v: CreativeView): CreativePhase {
  if (v.status === "brief") return "brief";
  if (v.status === "making_previews") return "making";
  if (v.status === "previews_failed") return v.safetySummary.dropped > 0 && v.previews.length === 0 ? "all_dropped" : "failed";
  return "ready";
}

/** Progress of the press that is making previews: finished ones out of those asked for. */
export function makingProgress(v: CreativeView): { done: number; total: number } {
  const job = v.jobs.find((j) => j.kind === "previews" || j.kind === "more");
  if (job) return { done: job.done, total: job.total };
  const total = v.previews.length || v.brief.count;
  return { done: v.previews.filter((p) => p.state !== "rendering").length, total };
}

/** A preview a merchant can act on (heart, tweak): ready or hearted, never one still being made or one that failed. */
export const isActionable = (p: PreviewView): boolean => p.state === "ready" || p.state === "shortlisted";

/** Previews that came through: shown as tiles (still being made, ready, hearted, on the way to final, final). */
export const isShownTile = (p: PreviewView): boolean => p.state !== "skipped" && p.state !== "dropped";

/**
 * The previews the creative page numbers ("Preview 2 of 4"): shown tiles that have come through (not still rendering, not failed). The api numbers the Shortlist with the same
 * list (`LANDED` in api `shortlist.ts`); a test on each side pins these states so the two cannot drift.
 */
export const LANDED_PREVIEW_STATES: PreviewView["state"][] = ["ready", "shortlisted", "finalizing", "final_ready", "final_blocked", "final_failed"];
export const isLandedTile = (p: PreviewView): boolean => LANDED_PREVIEW_STATES.includes(p.state);

// ── Finals ───────────────────────────────────────────────────────────────────────────────────────────────────

/** A shortlist row the Make final bar can make final: hearted, and not already on its way or made. */
export const isEligibleForFinal = (i: ShortlistItem): boolean => i.state === "shortlisted" && !i.lapsed && i.kind !== "words" && !i.finalEnded;

/**
 * The previews the choose sheet will make final: all of them by default (up to one press), or the ones the merchant left ticked. Only what is
 * still waiting counts: a preview that left the shortlist since it was ticked (a teammate removed it, a press started it) drops out of the
 * count and the price, so the figure shown and the price asked for are always the same number.
 */
export function chosenForFinal<T extends { previewId: string }>(items: T[], picked: ReadonlySet<string> | null, max = MAX_FINALS_PER_PRESS): T[] {
  // The default is the first press's worth; what the merchant ticks is theirs to choose, and the sheet says when it is over the limit.
  return picked ? items.filter((i) => picked.has(i.previewId)) : items.slice(0, max);
}

export type ShortlistChip = "waiting" | "making" | "ready" | "blocked" | "failed" | "changed" | "made" | "posted" | "scheduled";

/** What a words option's send makes it: "posted" once any channel took it, else "scheduled", else null (unused; an ad row alone is not a post). One rule for the chip, the badge and the ask. */
export function sentState(sent: WordsSent | null | undefined): "posted" | "scheduled" | null {
  if (!sent) return null;
  if (sent.posted.length > 0) return "posted";
  return sent.scheduled.length > 0 ? "scheduled" : null;
}

export function shortlistChip(i: ShortlistItem): ShortlistChip {
  if (i.lapsed) return "changed";
  // A words option that was used is not waiting any more.
  const used = sentState(i.sent);
  if (used) return used;
  switch (i.state) {
    case "finalizing":
      return "making";
    case "final_ready":
      return "ready";
    case "final_blocked":
      return "blocked";
    case "final_failed":
      return "failed";
    default:
      return i.finalEnded ? "made" : "waiting";
  }
}

/** Finals from one press are made one after another: the ones not yet started are waiting their turn. */
export type FinalPhase = "waiting" | "making" | "checking" | "ready" | "blocked" | "failed";

export const finalPhase = (f: Pick<FinalRow, "state">): FinalPhase => (f.state === "queued" ? "waiting" : f.state);

/** The summary line once finals are done and some did not come through: "{k} of {n} are ready. You're charged for the {k} that came through." */
export function finalsSummary(finals: FinalRow[]): string | null {
  if (finals.length === 0 || finals.some((f) => f.state === "queued" || f.state === "making" || f.state === "checking")) return null;
  const ready = finals.filter((f) => f.state === "ready").length;
  return ready === finals.length ? null : STUDIO_COPY.final.summary(ready, finals.length);
}

// ── The plan (S3) and the product picker (S4) ───────────────────────────────────────────────────────────────

export interface PickerProduct {
  id: string;
  title: string;
  /** The Library photo that leads: position 0, else the first. */
  photo?: { mediaId: string; url?: string; width?: number; height?: number };
}

/** The product picker's tiles: one per product, from the Library's product photos (CS-7a). A photo with no product link is not a product. */
export function groupProducts(items: ProductImage[]): PickerProduct[] {
  const lead = new Map<string, ProductImage>();
  for (const it of items) {
    if (!it.productId) continue;
    const prev = lead.get(it.productId);
    if (!prev || it.position < prev.position) lead.set(it.productId, it);
  }
  return [...lead.entries()].map(([id, item]) => {
    const width = item.media.width ?? item.width;
    const height = item.media.height ?? item.height;
    return {
      id,
      title: item.productTitle?.trim() || "Product",
      photo: { mediaId: item.media.id, ...(item.media.publicUrl ? { url: item.media.publicUrl } : {}), ...(width ? { width } : {}), ...(height ? { height } : {}) },
    };
  });
}

export interface PlanInput {
  /** Words only needs no photo: a product, or a line, is all the plan asks for. */
  words?: boolean;
  productIds: string[];
  /** What the picture should show (picture) and what the post says (words): the plan must say one of them, or hold a product. */
  scene?: string;
  line?: string;
  /** Which products have a photo (the Library's, or one the merchant chose). */
  hasPhoto: (productId: string) => boolean;
  titleOf: (productId: string) => string;
}

/** "empty": nothing to make a picture or words from yet. "no_photo": a chosen product has no photo. */
export type PlanBlock = { kind: "empty"; words: boolean } | { kind: "no_photo"; productId: string; title: string };

/**
 * Why "Make previews" cannot be pressed yet, or null. The plan must say something: a picture needs a product OR a scene, words need a product OR a line
 * (the api's BRIEF_EMPTY). A product with no photo blocks: the picture shows the real one, never an invented one.
 */
export function planBlock(p: PlanInput): PlanBlock | null {
  const words = !!p.words;
  if (p.productIds.length === 0) return (words ? p.line : p.scene)?.trim() ? null : { kind: "empty", words };
  if (words) return null;
  const missing = p.productIds.find((id) => !p.hasPhoto(id));
  return missing ? { kind: "no_photo", productId: missing, title: p.titleOf(missing) } : null;
}

/**
 * The photo list a brief sends: one media id per product, in the products' order, ONLY when every product has one (photos pair to products
 * by position on the api, so a short list would put a photo on the wrong product). Otherwise none, and the api uses each Library photo.
 */
export function photoMediaIdsFor(productIds: string[], photoOf: (productId: string) => string | undefined): string[] {
  const ids = productIds.map((id) => photoOf(id));
  return ids.every((x): x is string => !!x) ? (ids as string[]) : [];
}

/** The placeholder under "What should the post say?" taken from the idea. */
export function linePlaceholder(opts: { festival?: string | null; productTitle?: string | null }): string {
  const C = STUDIO_COPY.brief.line;
  if (opts.festival && opts.productTitle) return C.placeholderFestival(opts.festival, opts.productTitle);
  if (opts.productTitle) return C.placeholderProduct(opts.productTitle);
  return C.placeholderBlank;
}

/** Languages the plan can write in, shown by their own name (never a raw code). */
export const STUDIO_LANGUAGES: Array<{ code: string; name: string }> = [
  { code: "en", name: "English" },
  { code: "hi", name: "हिन्दी (Hindi)" },
  { code: "ta", name: "தமிழ் (Tamil)" },
  { code: "te", name: "తెలుగు (Telugu)" },
  { code: "bn", name: "বাংলা (Bengali)" },
  { code: "mr", name: "मराठी (Marathi)" },
  { code: "gu", name: "ગુજરાતી (Gujarati)" },
  { code: "pa", name: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "ar", name: "العربية (Arabic)" },
  { code: "fr-CA", name: "Français (Québec)" },
  { code: "fr", name: "Français" },
  { code: "es", name: "Español" },
];

// ── The tweak controls (S8) ─────────────────────────────────────────────────────────────────────────────────


/** The api's own plain set, added after the brand kit's colours (api `layout.ts` FALLBACK_SWATCHES). Only for the fallback palette below. */
const FALLBACK_SWATCHES: Swatch[] = [
  { key: "white", name: "White", hex: "#ffffff" },
  { key: "gold", name: "Gold", hex: "#ffd24a" },
  { key: "black", name: "Black", hex: "#111111" },
  { key: "red", name: "Deep red", hex: "#e63946" },
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "colour";

/**
 * The colours a merchant can pick, with the keys the api answers to. The api derives each key from the brand kit colour's name (a slug,
 * de-duplicated with "-2"), then adds its plain fallbacks; this repeats exactly that so a key sent here is one the api knows.
 */
export function paletteFromKit(colors: KitColor[]): Swatch[] {
  const out: Swatch[] = [];
  const used = new Set<string>();
  for (const c of colors) {
    if (!/^#[0-9a-fA-F]{6}$/.test(c.hex)) continue;
    const name = c.name?.trim() || (c.role ? c.role[0]!.toUpperCase() + c.role.slice(1) : c.hex);
    let key = slug(name);
    while (used.has(key)) key += "-2";
    used.add(key);
    out.push({ key, name, hex: c.hex.toLowerCase() });
  }
  for (const f of FALLBACK_SWATCHES) if (!used.has(f.key) && !out.some((s) => s.hex === f.hex)) out.push(f);
  return out;
}

/**
 * Where "Look closely" opens on a picture: the scroll position that puts the product (`crop`, fractions of the picture) in the middle of the window.
 * `content` is the zoomed picture's size and `view` the window's, in pixels. A picture with no crop opens where it always did (the top left).
 */
export function cropScroll(
  crop: { x: number; y: number; w: number; h: number } | null,
  content: { w: number; h: number },
  view: { w: number; h: number },
): { left: number; top: number } {
  if (!crop) return { left: 0, top: 0 };
  const at = (frac: number, size: number, window: number) => Math.round(Math.min(Math.max(0, size - window), Math.max(0, frac * size - window / 2)));
  return { left: at(crop.x + crop.w / 2, content.w, view.w), top: at(crop.y + crop.h / 2, content.h, view.h) };
}

/** The tweak for a typed wording: which field, and the op. Empty text is not sent. */
export function wordingOp(
  field: "headline" | "offer" | "cta",
  text: string,
): { op: "headline.set" | "offer.set" | "cta.set"; text: string } | null {
  const t = text.trim();
  if (!t) return null;
  return { op: field === "headline" ? "headline.set" : field === "offer" ? "offer.set" : "cta.set", text: Array.from(t).slice(0, WORDING_MAX[field]).join("") };
}

/**
 * Whether a picture can be made now. ★A picture with no product (`whole`) needs no cut-out, so it has its own switch beside product previews:
 * every place that offers more pictures asks this, or one made from scratch can't be added to (owner report, 2026-12-28).
 */
export function canMakePictures(capabilities: { previews: string; wholePicture: string }, whole: boolean): boolean {
  return capabilities.previews === "on" || (whole && capabilities.wholePicture === "on");
}

/**
 * ★ONE FINAL PER LOOK, as the screens know it: what the final of this look came to, or null while it can still be made. "exists" is the list saying so
 * (`finalEnded`), the picture's own state, or a ready final of the same `layoutVersion` (where the api sends it on a final).
 */
export function finalEndedOf(
  p: { id: string; state: string; layoutVersion?: number; finalEnded?: boolean },
  finals: Array<{ previewId: string; state: string; layoutVersion?: number }> = [],
): "exists" | "blocked" | "failed" | null {
  if (p.state === "final_blocked") return "blocked";
  if (p.state === "final_failed") return "failed";
  if (p.finalEnded || p.state === "final_ready") return "exists";
  return finals.some((f) => f.previewId === p.id && f.state === "ready" && f.layoutVersion !== undefined && f.layoutVersion === p.layoutVersion) ? "exists" : null;
}
