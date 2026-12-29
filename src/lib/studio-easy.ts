import type { BriefBody, BriefPatch, CreativeView, FinalRow, PreviewView } from "@/lib/api/creative-studio";
import { studioApi } from "@/lib/api/creative-studio";
import type { EasyPlan } from "@/lib/api/studio-easy";
import { isLandedTile, LINE_MAX, MAX_BRIEF_PRODUCTS, photoMediaIdsFor, SCENE_MAX } from "@/lib/studio-flow";

/** Pure helpers and the small browser memory of the simple Make page. No React. */

export const EASY_COUNT = 4;
export const EASY_FEWER = 2;

const cut = (s: string | undefined, max: number): string => Array.from((s ?? "").replace(/\s+/g, " ").trim()).slice(0, max).join("");

/**
 * The plan as a brief. The idea it came from is NOT part of the draft (`withIdea` false): Content Plan would say "Plan started" about an idea the merchant only looked at.
 * It is added by the press. A plan with no product must still say something, so the title stands in for a missing description.
 */
export function briefFromPlan(plan: EasyPlan, withIdea = false): BriefBody {
  const products = plan.products.slice(0, MAX_BRIEF_PRODUCTS);
  const media = new Map(products.map((p) => [p.id, p.mediaId]));
  const scene = cut(plan.scene, SCENE_MAX) || (products.length === 0 ? cut(plan.line || plan.title, SCENE_MAX) : "");
  return {
    kind: "image",
    ...(withIdea && plan.ideaId ? { ideaId: plan.ideaId, ...(plan.ideaKind ? { ideaKind: plan.ideaKind } : {}) } : {}),
    productIds: products.map((p) => p.id),
    line: cut(plan.line, LINE_MAX),
    ...(scene ? { scene } : {}),
    language: plan.language,
    format: plan.format,
    photoMediaIds: photoMediaIdsFor(products.map((p) => p.id), (id) => media.get(id)),
    count: EASY_COUNT,
  };
}

/** The same brief as a change to the draft already saved: an emptied description is cleared, not kept. */
export function patchFromPlan(plan: EasyPlan): BriefPatch {
  const { kind: _kind, ...rest } = briefFromPlan(plan);
  void _kind;
  return { ...rest, scene: rest.scene ?? "" };
}

/** "Christmas hamper · Large, in warm morning light". */
export function showsLine(plan: EasyPlan): string {
  return [plan.products.map((p) => p.title).join(", "), plan.scene ?? ""].filter(Boolean).join(", ");
}

/** The newest final of each preview (the api lists the newest first). */
function latestByPreview(finals: FinalRow[]): Map<string, FinalRow> {
  const out = new Map<string, FinalRow>();
  for (const f of finals) if (!out.has(f.previewId)) out.set(f.previewId, f);
  return out;
}

/** Where the previews and finals of one creative stand, for the simple page. */
export type EasyStage = "start" | "making" | "failed" | "pick" | "finalizing" | "post" | "sent";

export function easyStage(view: CreativeView): EasyStage {
  if (view.status === "brief") return "start";
  if (view.status === "making_previews" || view.jobs.some((j) => j.kind === "previews" || j.kind === "more")) return "making";
  const finals = [...latestByPreview(view.finals).values()];
  if (finals.some((f) => f.state === "queued" || f.state === "making" || f.state === "checking")) return "finalizing";
  const ready = readyFinal(view);
  if (ready) return view.versions.some((v) => v.finalId === ready.id && (v.state === "scheduled" || v.state === "published")) ? "sent" : "post";
  return pickable(view).length > 0 ? "pick" : "failed";
}

/** The pictures a merchant can still take to a final: one whose final did not come through is offered again. */
export function pickable(view: CreativeView): PreviewView[] {
  return view.previews.filter((p) => isLandedTile(p) && p.state !== "finalizing" && p.state !== "final_ready");
}

export function readyFinal(view: CreativeView): FinalRow | undefined {
  return [...latestByPreview(view.finals).values()].find((f) => f.state === "ready");
}

/** What a press is for, so a lost answer can be checked against what is really there before anything is pressed again. */
export type Bought = { kind: "previews" } | { kind: "more"; had: number } | { kind: "final"; previewId: string };

export function wasBought(view: CreativeView, b: Bought): boolean {
  if (b.kind === "previews") return view.status !== "brief" && view.status !== "previews_failed";
  if (b.kind === "more") return view.jobs.some((j) => j.kind === "more" || j.kind === "previews") || view.previews.length > b.had;
  const f = latestByPreview(view.finals).get(b.previewId);
  return (!!f && f.state !== "failed" && f.state !== "blocked") || view.previews.some((p) => p.id === b.previewId && (p.state === "finalizing" || p.state === "final_ready"));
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
