import type { BriefBody, BriefPatch, CreativeView, FinalRow, PreviewView } from "@/lib/api/creative-studio";
import { studioApi } from "@/lib/api/creative-studio";
import type { EasyPlan } from "@/lib/api/studio-easy";
import { ApiError } from "@/lib/api";
import { creativeApi } from "@/lib/api/creative";
import type { CommitPlanRequest } from "@/lib/scheduler/types";
import { isLandedTile, LINE_MAX, MAX_BRIEF_PRODUCTS, SCENE_MAX } from "@/lib/studio-flow";

/** Pure helpers and the small browser memory of the simple Make page. No React. */

export const EASY_COUNT = 4;
export const EASY_FEWER = 2;

const cut = (s: string | undefined, max: number): string => Array.from((s ?? "").replace(/\s+/g, " ").trim()).slice(0, max).join("");

/**
 * The plan as a brief. The idea it came from is NOT part of the draft (`withIdea` false): Content Plan would say "Plan started" about an idea the merchant only looked at.
 * It is added by the press. A plan with no product must still say something, so the title stands in for a missing description.
 */
export function briefFromPlan(plan: EasyPlan, withIdea = false, ads = false): BriefBody {
  // ★The api pairs photos with products by position, so products with a chosen photo go first: then no chosen photo is ever dropped while another product has none.
  const products = plan.products.slice(0, MAX_BRIEF_PRODUCTS).sort((a, b) => Number(!a.mediaId) - Number(!b.mediaId));
  const scene = cut(plan.scene, SCENE_MAX) || (products.length === 0 ? cut(plan.line || plan.title, SCENE_MAX) : "");
  return {
    kind: "image",
    ...(withIdea && plan.ideaId ? { ideaId: plan.ideaId, ...(plan.ideaKind ? { ideaKind: plan.ideaKind } : {}) } : {}),
    productIds: products.map((p) => p.id),
    line: cut(plan.line, LINE_MAX),
    ...(scene ? { scene } : {}),
    language: plan.language,
    format: plan.format,
    photoMediaIds: products.flatMap((p) => (p.mediaId ? [p.mediaId] : [])),
    count: EASY_COUNT,
    ...(ads && plan.format === "feed" ? { style: "ad" as const } : {}),
  };
}

/** The same brief as a change to the draft already saved: an emptied description is cleared, not kept. `ads`: designed ads are on, so the style is said either way. */
export function patchFromPlan(plan: EasyPlan, ads = false): BriefPatch {
  const { kind: _kind, style, ...rest } = briefFromPlan(plan, false, ads);
  void _kind;
  // ★The draft is shared with Advanced, which can give it a reference and a use. A plan from here has neither, and the api refuses a reference beside a product.
  return { ...rest, scene: rest.scene ?? "", referenceMediaId: null, use: null, ...(ads ? { style: style ?? null } : {}) };
}

/** "Christmas hamper · Large, in warm morning light". */
export function showsLine(plan: EasyPlan): string {
  return [plan.products.map((p) => p.title).filter(Boolean).join(", "), plan.scene ?? ""].filter(Boolean).join(", ");
}

/** The newest final of each preview (the api lists the newest first). */
export function latestByPreview(finals: FinalRow[]): Map<string, FinalRow> {
  const out = new Map<string, FinalRow>();
  for (const f of finals) if (!out.has(f.previewId)) out.set(f.previewId, f);
  return out;
}

/** Where the previews and finals of one creative stand, for the simple page. */
export type EasyStage = "start" | "making" | "failed" | "pick" | "aside" | "finalizing" | "post" | "sent";

export function easyStage(view: CreativeView): EasyStage {
  if (view.status === "brief") return "start";
  if (view.status === "making_previews" || view.jobs.some((j) => j.kind === "previews" || j.kind === "more")) return "making";
  const finals = [...latestByPreview(view.finals).values()];
  if (finals.some((f) => f.state === "queued" || f.state === "making" || f.state === "checking")) return "finalizing";
  const ready = readyFinal(view);
  // Designed ads are posted one each: the creative is done with only when no ready one is left to post.
  if (ready && hasAds(view)) return unsentFinals(view).length > 0 ? "post" : "sent";
  if (ready) return view.versions.some((v) => v.finalId === ready.id && (v.state === "scheduled" || v.state === "published")) ? "sent" : "post";
  if (pickable(view).length > 0) return "pick";
  // Options came through and none is left to take: each was "Not for me" (the api moves those to `earlier`, and drops the old ones from the view). The status says so; it
  // is not a failure, and the api takes only "more" here.
  return view.status === "previews_ready" || view.status === "has_final" ? "aside" : "failed";
}

/** The pictures a merchant can still take to a final: one whose final did not come through is offered again. */
export function pickable(view: CreativeView): PreviewView[] {
  // A designed ad whose words or product are being lifted is still the same ad: it stays where it is.
  return view.previews.filter((p) => (isLandedTile(p) && p.state !== "finalizing" && p.state !== "final_ready") || isOpening(p));
}

export const hasAds = (view: CreativeView): boolean => view.previews.some((p) => !!p.ad);
export const isOpening = (p: PreviewView): boolean => p.state === "rendering" && p.ad?.stage === "done";

/** A used ad still on its way to its full-quality picture: its words or product being set, or its final being made. */
export function isOnTheWay(view: CreativeView, previewId: string): boolean {
  const p = view.previews.find((x) => x.id === previewId);
  const f = latestByPreview(view.finals).get(previewId);
  if (p && (isOpening(p) || p.state === "finalizing")) return true;
  if (f && (f.state === "queued" || f.state === "making" || f.state === "checking")) return true;
  return view.jobs.some((j) => j.then === "final" && !!j.pictures?.some((x) => x.id === previewId));
}

export interface MissedAd {
  id: string;
  /**
   * final: it did not come through. refused: it was never started (`message`). finalRefused: its words were set and the final then could not start (`message`).
   * lift: its words could not be set first. never: no final and nothing on the way.
   */
  why: "final" | "refused" | "finalRefused" | "lift" | "never";
  message?: string;
  /** Its words were set in a real font and charged: only the full-quality picture was not made. */
  wordsSet?: true;
}

/** ★A used ad is never just gone: the ones with no full-quality picture and none on the way. */
export function missedAds(view: CreativeView, using: readonly string[], refused?: { ids: string[]; message: string }): MissedAd[] {
  const finals = latestByPreview(view.finals);
  const failed = [...finals.values()].filter((f) => f.state === "failed" || f.state === "blocked").map((f) => f.previewId);
  const notStarted = view.previews.filter((p) => p.ad?.finalRefused).map((p) => p.id);
  return [...new Set([...using, ...(refused?.ids ?? []), ...failed, ...notStarted])].flatMap((id): MissedAd[] => {
    const p = view.previews.find((x) => x.id === id);
    const f = finals.get(id);
    if (!p || p.state === "final_ready" || f?.state === "ready" || isOnTheWay(view, id)) return [];
    const wordsSet = p.ad?.opened.words ? { wordsSet: true as const } : {};
    if (f && (f.state === "failed" || f.state === "blocked")) return [{ id, why: "final", ...wordsSet }];
    if (refused?.ids.includes(id)) return [{ id, why: "refused", message: refused.message }];
    const after = p.ad?.finalRefused;
    if (after) return [{ id, why: "finalRefused", message: after.message, ...wordsSet }];
    return [{ id, why: view.lastPress?.kind === "open_words" && !!view.lastPress.failed && p.ad?.needsReset ? "lift" : "never", ...wordsSet }];
  });
}

/** What the merchant has set on the post screens, by final, so that leaving them (to make an ad again) loses none of it. */
export interface PostDrafts {
  channel?: string | null;
  text: Record<string, string>;
  times: Record<string, { date: Date; timezone?: string }>;
  dropped?: string[];
}
export const NO_DRAFTS: PostDrafts = { text: {}, times: {} };
export const withDraft = (d: PostDrafts, p: Partial<PostDrafts>): PostDrafts => ({
  channel: p.channel ?? d.channel,
  text: { ...d.text, ...p.text },
  times: { ...d.times, ...p.times },
  dropped: p.dropped ?? d.dropped,
});

/** The ads that go on the post screen: the used ones when that is known, else every one not sent; in the order they were shown. */
export function postable(view: CreativeView, using: readonly string[] = []): FinalRow[] {
  const unsent = unsentFinals(view);
  const mine = unsent.filter((f) => using.includes(f.previewId));
  const order = view.previews.map((p) => p.id);
  return [...(mine.length > 0 ? mine : unsent)].sort((a, b) => order.indexOf(a.previewId) - order.indexOf(b.previewId));
}

/** How long an ad whose words have just been set is waited for before its final is called missing: the api starts it right after. */
export const GAP_GRACE_MS = 90_000;

/** The ads picked to go on with, kept per creative: the step left at, which are marked ready and the one being looked at. */
export interface Round {
  step: "pick" | "edit";
  picked: string[];
  ready: string[];
  current: string | null;
}

export interface EasyNextInput {
  view?: CreativeView;
  /** From the session: what was pressed for, what the last press did not start, when each gap was first seen. */
  using?: readonly string[];
  refused?: { ids: string[]; message: string };
  gapSince?: Record<string, number>;
  fromCreative?: boolean;
  /** The creative the session names is not there. */
  gone?: boolean;
  round?: Round;
  /** Back was pressed on this visit: Pick is shown though posts are waiting. A new visit goes to them. */
  backed?: boolean;
  /** The ticks on Pick as this browser has them; absent: the hearted ads are ticked. */
  ticks?: string[];
  /** The finals on the post screen. */
  posting: string[] | null;
  /** A priced press is on its way: what was read may be from before it. */
  busy: boolean;
  adsOn: boolean;
  now: number;
}

export interface EasyNext {
  stage: Exclude<EasyStage, "sent"> | "edit";
  /** Where the step bar stands; null on every other screen. */
  step: "pick" | "edit" | "post" | null;
  isAds: boolean;
  /** The ads of the round that can still be edited, in the order shown. */
  picked: string[];
  ready: string[];
  current: string | null;
  ticks: string[];
  /** The finals being posted (the same list while it holds). */
  posting: string[] | null;
  missed: MissedAd[];
  /** On Pick: how many ready ads wait to be posted, so the screen can lead back to them. */
  toPost: number;
  /** Read the creative again although nothing in it says it is being worked on. */
  poll: boolean;
  /** Ads whose gap starts now: their time is to be kept. */
  stamp: string[];
  /** ★The work is finished with: it may be forgotten. */
  clearSession: boolean;
}

/**
 * ★WHAT HAPPENS NEXT is decided here and only here, from what the api says, what this browser remembers and what is open. Money hangs on it: an ad paid for must never
 * drop off the page, and a finished one must never be offered again.
 */
export function easyNext(i: EasyNextInput): EasyNext {
  const { view, using = [], refused, round } = i;
  if (!view) {
    const picked = round?.picked ?? [];
    return { stage: "start", step: null, isAds: false, picked, ready: round?.ready ?? [], current: round?.current ?? null, ticks: i.ticks ?? [], posting: i.posting, missed: [], toPost: 0, poll: false, stamp: [], clearSession: !!(i.gone && i.fromCreative) };
  }
  const raw = easyStage(view);
  const isAds = hasAds(view) || (view.brief.style === "ad" && i.adsOn && view.previews.length === 0);
  const ads = pickable(view).filter((p) => p.ad);
  const order = view.previews.map((p) => p.id);
  const known = i.busy ? order : ads.map((p) => p.id);
  const picked = order.filter((id) => known.includes(id) && !!round?.picked.includes(id));
  const ready = picked.filter((id) => round?.ready.includes(id));
  const current = round?.current && picked.includes(round.current) ? round.current : (picked.find((id) => !ready.includes(id)) ?? picked[0] ?? null);
  const ticks = (i.ticks ?? view.previews.filter((p) => p.liked || p.state === "shortlisted").map((p) => p.id)).filter((id) => ads.some((p) => p.id === id));

  const finals = latestByPreview(view.finals);
  const gap = !isAds
    ? []
    : using.filter((id) => {
        const p = view.previews.find((x) => x.id === id);
        return !!p?.ad?.opened.words && p.state !== "final_ready" && !finals.has(id) && !refused?.ids.includes(id) && !isOnTheWay(view, id);
      });
  const waiting = gap.filter((id) => {
    // ★A final the api says it could not start is not waited for.
    if (view.previews.find((p) => p.id === id)?.ad?.finalRefused) return false;
    const since = i.gapSince?.[id];
    return since === undefined || i.now - since < GAP_GRACE_MS;
  });
  const setting = isAds && (view.jobs.some((j) => j.then === "final") || using.some((id) => isOnTheWay(view, id)) || waiting.length > 0);

  const editing = isAds && round?.step === "edit" && picked.length > 0 && raw !== "start" && raw !== "making";
  let stage: EasyNext["stage"] = raw === "sent" ? (i.posting || i.busy || editing ? "post" : "start") : raw;
  if (setting && raw !== "start" && raw !== "making") stage = "finalizing";
  else if (editing) stage = "edit";
  // Left on Pick with ads to choose from: Pick while this visit went Back to it, or once nothing is waiting to be posted.
  else if (round?.step === "pick" && ads.length > 0 && ((i.backed && raw === "post") || (raw === "sent" && !i.posting))) stage = "pick";

  const list = stage === "post" && isAds && !i.posting ? postable(view, using).map((f) => f.id) : null;
  const posting = setting ? null : (i.posting ?? (list && list.length > 0 ? list : null));
  const step = !isAds ? null : stage === "edit" || stage === "post" ? stage : stage === "pick" && ads.length > 0 ? "pick" : null;
  return {
    stage,
    step,
    isAds,
    picked,
    ready,
    current,
    ticks,
    posting,
    missed: isAds ? missedAds(view, using, refused).filter((m) => !waiting.includes(m.id)) : [],
    toPost: isAds && stage === "pick" && raw === "post" ? postable(view, using).length : 0,
    poll: waiting.length > 0,
    stamp: waiting.filter((id) => i.gapSince?.[id] === undefined),
    clearSession: raw === "sent" && !i.busy && !posting && !setting && stage !== "edit" && stage !== "pick",
  };
}

/** Ready finals nothing has been scheduled or posted from. */
export function unsentFinals(view: CreativeView): FinalRow[] {
  return [...latestByPreview(view.finals).values()].filter((f) => f.state === "ready" && !view.versions.some((v) => v.finalId === f.id && (v.state === "scheduled" || v.state === "published")));
}

export function readyFinal(view: CreativeView): FinalRow | undefined {
  return [...latestByPreview(view.finals).values()].find((f) => f.state === "ready");
}

/** What a press is for, so a lost answer can be checked against what is really there before anything is pressed again. */
export type Bought =
  | { kind: "previews" }
  | { kind: "more"; had: number }
  | { kind: "final"; previewId: string }
  /** Several ads in one press. */
  | { kind: "finals"; previewIds: string[] }
  | { kind: "open"; previewId: string; part: "words" | "product" };

export function wasBought(view: CreativeView, b: Bought): boolean {
  if (b.kind === "previews") return view.status !== "brief" && view.status !== "previews_failed";
  if (b.kind === "more") return view.jobs.some((j) => j.kind === "more" || j.kind === "previews") || view.previews.length > b.had;
  if (b.kind === "open") return view.previews.some((p) => p.id === b.previewId && (isOpening(p) || !!p.ad?.opened[b.part]));
  const finals = latestByPreview(view.finals);
  const bought = (id: string) => {
    const f = finals.get(id);
    // A designed ad being set in a real font first has no final yet: it is being worked on.
    return (!!f && f.state !== "failed" && f.state !== "blocked") || view.previews.some((p) => p.id === id && (p.state === "finalizing" || p.state === "final_ready" || isOpening(p)));
  };
  return (b.kind === "final" ? [b.previewId] : b.previewIds).some(bought);
}

/** ★NEVER BUY IT TWICE. Reads the creative; a read that fails throws, and then nothing is pressed. */
export async function alreadyBought(creativeId: string, b: Bought): Promise<boolean> {
  return wasBought(await studioApi.creative(creativeId), b);
}

// ── What this browser remembers ─────────────────────────────

export interface EasySession {
  plan: EasyPlan;
  /** The merchant asked for this plan in words: it is kept over the suggestions. A suggestion nothing was made from is read fresh. */
  asked?: boolean;
  creativeId?: string;
  /** A press whose answer never arrived. */
  lost?: Bought;
  /** The idea of a plan that was pressed, waiting to be linked once the api is seen to have accepted the press. */
  idea?: { ideaId: string; ideaKind?: string };
  post?: PostAttempt;
  /** Designed ads: the hearts this flow gave, so unticking takes back only those. */
  hearted?: string[];
  /** Designed ads: the hearts that were there already, the merchant's own: never ours, also after an edit takes one off and it is given again. */
  own?: string[];
  /** Designed ads: what is ticked on Pick, and the round gone on with. */
  ticks?: string[];
  round?: Round;
  /** Designed ads: the ones pressed for, so their words being set again reads as "being made", and only they are offered to post. */
  using?: string[];
  /** Designed ads: the ones the last press did not start, and what it said. */
  refused?: { ids: string[]; message: string };
  /** Designed ads: when each was first seen with its words set and no final yet (`easyNext`). */
  gapSince?: Record<string, number>;
  /** Opened from a link to one ad: the plan is read from the saved creative. */
  fromCreative?: boolean;
  /** Designed ads: what is known of each ad's own schedule, by final. */
  posts?: Record<string, PostAttempt>;
}

/** A schedule that may or may not have been made. `attempt` is part of its Idempotency-Key; `bodies` are what was sent under that key, each with the picture size it carried. */
export interface PostAttempt {
  finalId: string;
  attempt: number;
  bodies: Array<{ body: CommitPlanRequest; versionId: string }>;
}

const sessionKey = (userId: string, businessId: string) => `studio.easy.${userId}.${businessId}`;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // not remembered
  }
}

export function readSession(userId: string, businessId: string): EasySession | null {
  const raw = read(sessionKey(userId, businessId));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as EasySession;
    return v?.plan?.title && Array.isArray(v.plan.products) ? v : null;
  } catch {
    return null;
  }
}

export const writeSession = (userId: string, businessId: string, s: EasySession | null): void => write(sessionKey(userId, businessId), s ? JSON.stringify(s) : null);

// ── Finishing on another device ─────────────────────────────

const doneKey = (userId: string, businessId: string) => `studio.easy.done.${userId}.${businessId}`;
function doneList(userId: string, businessId: string): string[] {
  try {
    const v = JSON.parse(read(doneKey(userId, businessId)) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
/** Posted, kept or left behind here: not offered again in this browser. */
export const markDone = (userId: string, businessId: string, creativeId: string): void =>
  write(doneKey(userId, businessId), JSON.stringify([creativeId, ...doneList(userId, businessId).filter((x) => x !== creativeId)].slice(0, 30)));

export const RESUME_DAYS = 3;

/**
 * The plan as a saved creative still tells it: what it showed and said. Why it was suggested and where it was going are not kept, so neither is claimed. EVERY product of
 * the brief stays, whether or not its name is known; `names` holds names looked up beyond the previews'.
 */
export function planFromCreative(view: CreativeView, title: string, names: ReadonlyMap<string, string> = new Map()): EasyPlan {
  const seen = [...view.previews, ...(view.earlier ?? [])];
  const titles = new Map(seen.map((p) => [p.productId, p.productTitle]));
  const headline = seen.find((p) => p.headline)?.headline;
  return {
    title: headline || title,
    why: "",
    products: view.brief.productIds.map((id, i) => {
      const mediaId = view.brief.photoMediaIds?.[i];
      return { id, title: titles.get(id) || names.get(id) || "", ...(mediaId ? { mediaId } : {}) };
    }),
    ...(view.brief.scene ? { scene: view.brief.scene } : {}),
    ...(view.brief.line ? { line: view.brief.line } : {}),
    language: view.brief.language,
    format: view.brief.format,
    timeZone: "",
  };
}

/** Names of the brief's products the previews do not carry. A lookup that fails leaves the name unknown and the product in place. */
async function productNames(view: CreativeView): Promise<Map<string, string>> {
  const known = new Set(view.previews.filter((p) => p.productTitle).map((p) => p.productId));
  const found = await Promise.all(
    view.brief.productIds
      .filter((id) => !known.has(id))
      .map(async (id) => {
        const title = await studioApi.productImages({ productId: id, limit: 1 }).then((r) => r.items?.[0]?.productTitle, () => undefined);
        return [id, title ?? ""] as const;
      }),
  );
  return new Map(found);
}

/** The newest recent picture with options or a final still waiting, from the routes Studio already has; null when there is none. */
async function findWaiting(userId: string, businessId: string, title: string, now: number): Promise<EasySession | null> {
  const pages = await Promise.all((["making_previews", "previews_ready", "has_final"] as const).map((status) => creativeApi.library({ view: "made", status })));
  const done = new Set(doneList(userId, businessId));
  const recent = pages
    .flatMap((p) => p.items ?? [])
    .filter((i) => i.kind === "image" && i.publish.state === "none" && !i.publish.inAd && !done.has(i.id) && Date.parse(i.updatedAt) > now - RESUME_DAYS * 86_400_000)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 3);
  for (const item of recent) {
    const view = await studioApi.creative(item.id);
    const stage = easyStage(view);
    // "Just save to Drive" (chosen in Advanced) is finished already.
    if (stage !== "start" && stage !== "sent" && stage !== "failed" && stage !== "aside" && view.brief.use !== "drive") return { plan: planFromCreative(view, title, await productNames(view)), creativeId: view.id };
  }
  return null;
}

/**
 * What to OFFER when this browser has no work of its own (a plan asked for in words, a press still unanswered, or pictures being made): started on a phone, finished on a
 * laptop. ★Offered, never taken up by itself: the api does not say who made a picture or from which page, so it may be a teammate's or Advanced's. A read that fails
 * changes nothing.
 */
export async function workToResume(userId: string, businessId: string, local: EasySession | null, title: string, now = Date.now()): Promise<EasySession | null> {
  if (local?.asked || local?.lost) return null;
  try {
    if (local?.creativeId) {
      try {
        if (easyStage(await studioApi.creative(local.creativeId)) !== "start") return null;
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) return null;
      }
    }
    return await findWaiting(userId, businessId, title, now);
  } catch {
    return null;
  }
}

/** What "Advanced" hands over: the plan on screen, and the draft it is saved as (used only while nothing has been made from it). */
export interface HandOff {
  plan: EasyPlan;
  creativeId?: string;
}

const HANDOFF = "studio.easy.handoff";
export function handOff(businessId: string, h: HandOff | null): void {
  try {
    if (h) window.sessionStorage.setItem(HANDOFF, JSON.stringify({ businessId, ...h }));
    else window.sessionStorage.removeItem(HANDOFF);
  } catch {
    // Advanced opens blank
  }
}
export function peekHandOff(businessId: string): HandOff | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(HANDOFF) ?? "null") as (HandOff & { businessId: string }) | null;
    return v && v.businessId === businessId && v.plan?.title ? { plan: v.plan, ...(v.creativeId ? { creativeId: v.creativeId } : {}) } : null;
  } catch {
    return null;
  }
}
