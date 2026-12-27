import type { PipelineIdea } from "@/app/(site)/dashboard/strategist/components/kanban-card";
import type { PostIdea } from "@/lib/api/creative";
import { STUDIO_COPY } from "@/lib/studio-copy";

/**
 * Content > Plan: five idea lists become one (Console redesign, MAP content-plan). Pure, so the rules are tested.
 * The ideas come from two places: the content pipeline (`/v1/content/ideas`: news, holidays, your own, what is working) and Studio's post ideas.
 */

export type PlanKind = "holiday" | "news" | "studio" | "yours" | "working";

export const PLAN_KIND_LABEL: Record<PlanKind, string> = {
  holiday: "Holidays",
  news: "News",
  studio: "Studio",
  yours: "Your ideas",
  working: "From what's working",
};

/** The pill words on a row. */
export const PLAN_KIND_PILL: Record<PlanKind, string> = {
  holiday: "Holiday",
  news: "News",
  studio: "Studio",
  yours: "Your idea",
  working: "From what's working",
};

export const PLAN_KINDS: readonly PlanKind[] = ["holiday", "news", "studio", "yours", "working"];

export interface PlanIdea {
  key: string;
  origin: "pipeline" | "studio";
  id: string;
  kind: PlanKind;
  title: string;
  /** "Why now", in the api's own words. */
  why: string;
  /** ISO time it was added, when known. */
  addedAt: string | null;
  /** The words Create starts from. */
  seed: string;
  /** Studio only: the Studio brief that makes previews for it. */
  studioId?: string;
}

/** Which list a pipeline idea belongs to, from its `source` (the api's own word). An unknown source reads as "what's working". */
export function kindOfPipeline(idea: Pick<PipelineIdea, "source" | "sourceProvenance">): PlanKind {
  const s = (idea.source ?? "").toLowerCase();
  if (s === "trending" || s.includes("news") || (idea.sourceProvenance?.length ?? 0) > 0) return "news";
  if (s.includes("season") || s.includes("holiday") || s.includes("festival") || s.includes("event")) return "holiday";
  if (s === "" || s === "manual" || s === "user" || s === "human" || s === "user_created" || s === "merchant") return "yours";
  return "working";
}

/** Pipeline stages that still are an idea. Later stages (writing, review, scheduled) live in Needs your OK and the Calendar. */
export const IDEA_STAGES = ["brainstorm", "planned", "brief_ready"] as const;

export function fromPipeline(grouped: Record<string, PipelineIdea[]> | undefined): { open: PlanIdea[]; setAside: PlanIdea[] } {
  const row = (i: PipelineIdea): PlanIdea => ({
    key: `p:${i._id}`,
    origin: "pipeline",
    id: i._id,
    kind: kindOfPipeline(i),
    title: i.title,
    why: (i.description ?? i.angle ?? "").trim(),
    addedAt: i.createdAt ?? null,
    seed: [i.title, i.description].filter(Boolean).join("\n\n"),
  });
  const open = IDEA_STAGES.flatMap((s) => grouped?.[s] ?? []).map(row);
  const setAside = (grouped?.archived ?? []).map(row);
  const byNewest = (a: PlanIdea, b: PlanIdea) => (b.addedAt ?? "").localeCompare(a.addedAt ?? "");
  return { open: open.sort(byNewest), setAside: setAside.sort(byNewest) };
}

/** A Studio idea as a Plan row. A festival idea is a holiday; every other kind is Studio's. */
export function fromStudio(ideas: readonly PostIdea[] | undefined): PlanIdea[] {
  return (ideas ?? []).map((i) => {
    const kind: PlanKind = i.kind === "festival" ? "holiday" : "studio";
    const names = i.products.slice(0, 2).map((p) => p.title).join(" and ");
    const festival = typeof i.facts.festival === "string" ? i.facts.festival : typeof i.facts.name === "string" ? i.facts.name : null;
    const title =
      i.kind === "festival" ? `${festival ?? "A festival"}: a post for it` : names ? `${STUDIO_COPY.kinds[i.kind] ?? "Post"}: ${names}` : (STUDIO_COPY.kinds[i.kind] ?? "A post idea");
    return { key: `s:${i.id}`, origin: "studio", id: i.id, kind, title, why: i.reason, addedAt: null, seed: `${title}\n\n${i.reason}`, studioId: i.id };
  });
}

/** Rows for a chip and a search. */
export function filterIdeas(ideas: readonly PlanIdea[], kind: PlanKind | "all", q: string): PlanIdea[] {
  const needle = q.trim().toLowerCase();
  return ideas.filter((i) => (kind === "all" || i.kind === kind) && (!needle || i.title.toLowerCase().includes(needle) || i.why.toLowerCase().includes(needle)));
}

export function kindCounts(ideas: readonly PlanIdea[]): Record<PlanKind | "all", number> {
  const out: Record<PlanKind | "all", number> = { all: ideas.length, holiday: 0, news: 0, studio: 0, yours: 0, working: 0 };
  for (const i of ideas) out[i.kind] += 1;
  return out;
}

export interface SeasonalEventRow {
  name: string;
  /** 1..12 */
  month: number;
  dates?: Record<string, string>;
  status?: "confirmed" | "tentative" | "postponed" | "cancelled";
  /** A holiday kept in one region only: it makes no ideas (the api's rule). */
  region?: string;
}

/** A holiday row's key: its name and month (the list has no id). ONE definition: the Holidays page, Coming up and the api's idea link all use it. */
export const holidayKey = (e: { name: string; month: number }): string => `${e.name}|${e.month}`;

export interface ComingUpRow {
  name: string;
  /** `<name>|<month>`: the key the api links ideas to a holiday by. */
  key: string;
  /** False for a date that makes no ideas yet (tentative): it never says "no idea yet". */
  canGetIdeas: boolean;
  /** "Thu 25 Dec", or "in December" when only the month is known. */
  when: string;
  /** Whole days from `now`, or null when only the month is known. */
  inDays: number | null;
}

/** The page's own copy of the api's rule, used only until its answer arrives: tentative, postponed, cancelled and regional dates make no ideas. */
const makesIdeas = (e: SeasonalEventRow): boolean => (e.status === undefined || e.status === "confirmed") && e.region === undefined;

const DAY = 86_400_000;
const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/**
 * The holidays and events in the next `days` days. An event with a date for this or next year is placed on it; one with only a month counts
 * when that month is the current one or the next one. Postponed and cancelled events are left out. Nearest first.
 */
export function comingUp(events: readonly SeasonalEventRow[], now: Date, days = 60): ComingUpRow[] {
  const today = utcDay(now);
  const out: Array<ComingUpRow & { sort: number }> = [];
  for (const e of events) {
    if (e.status === "postponed" || e.status === "cancelled") continue;
    const year = now.getUTCFullYear();
    const exact = [e.dates?.[String(year)], e.dates?.[String(year + 1)]].filter((d): d is string => !!d).map((d) => Date.parse(`${d}T00:00:00Z`)).filter((t) => !Number.isNaN(t));
    const at = exact.find((t) => t >= today && t <= today + days * DAY);
    if (at !== undefined) {
      out.push({ name: e.name, key: holidayKey(e), canGetIdeas: makesIdeas(e), when: fmtDay(at), inDays: Math.round((at - today) / DAY), sort: at });
      continue;
    }
    if (exact.length > 0) continue; // dated, and not inside the window
    const thisMonth = now.getUTCMonth() + 1;
    const nextMonth = (thisMonth % 12) + 1;
    if (e.month === thisMonth || e.month === nextMonth) out.push({ name: e.name, key: holidayKey(e), canGetIdeas: makesIdeas(e), when: `in ${MONTHS[e.month - 1]}`, inDays: null, sort: today + (e.month === thisMonth ? 0 : 31) * DAY + 1 });
  }
  return out.sort((a, b) => a.sort - b.sort).map((r) => ({ name: r.name, key: r.key, canGetIdeas: r.canGetIdeas, when: r.when, inDays: r.inDays }));
}

/**
 * The address of Create for a Plan row's "Write it". ★Only a CONTENT idea (a 24-hex `cnt_ideas` id) is sent as `idea=`: a Studio post idea (`s:<id>`) is Studio's own and is not a content idea, so its Write it
 * carries the words only (a plain seed) and the api never looks for a draft of it.
 */
export function writeItHref(base: string, row: { _id: string; title: string }, seed: string): string {
  const content = /^[0-9a-f]{24}$/i.test(row._id) ? `&idea=${encodeURIComponent(row._id)}` : "";
  return `${base}?text=${encodeURIComponent(seed)}&label=${encodeURIComponent(row.title)}${content}`;
}
