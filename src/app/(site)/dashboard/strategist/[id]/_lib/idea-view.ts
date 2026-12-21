import type { IdeaDetail } from "../_components/shared";
// Small local copies keep this page from pulling the whole Plan library into its first load.
const ORIGIN_LABEL: Record<string, string> = {
  holiday: "Holiday",
  news: "News",
  customer_question: "Customer question",
  growth_plan: "Growth campaign",
  worked_before: "Worked before",
  studio: "Studio",
  your_idea: "Your idea",
  trend: "Search trend",
  store: "Your store",
};
const MONTH_SHORT = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function originOf(i: { origin?: string; source?: string }): string {
  if (i.origin) return i.origin;
  const s = (i.source ?? "").toLowerCase();
  if (s === "trending" || s.includes("news")) return "news";
  if (s.includes("season") || s.includes("holiday") || s.includes("festival") || s.includes("event")) return "holiday";
  if (s === "" || s === "manual" || s === "user" || s === "human" || s === "user_created" || s === "merchant") return "your_idea";
  return "worked_before";
}

/** The idea page: what each step is called, which one a status is on, and the plain words for facts, strength and origin. No network here. */

export type Panel = "overview" | "brief" | "write" | "review" | "publish" | "versions";
export type Step = Exclude<Panel, "versions">;

export const STEPS: { key: Step; n: number; label: string; title: string }[] = [
  { key: "overview", n: 1, label: "Idea", title: "The idea" },
  { key: "brief", n: 2, label: "Outline", title: "The outline it was written from" },
  { key: "write", n: 3, label: "Writing", title: "The draft" },
  { key: "review", n: 4, label: "Your OK", title: "Your OK" },
  { key: "publish", n: 5, label: "Going out", title: "Going out" },
];

/** Each status's open step. */
export const STAGE_PANEL_MAP: Record<string, Step> = {
  brainstorm: "overview",
  planned: "overview",
  brief_ready: "brief",
  writing: "write",
  in_progress: "write",
  review: "review",
  approved: "review",
  scheduled: "publish",
  published: "publish",
};

export const stepOf = (status: string): Step => STAGE_PANEL_MAP[status] ?? "overview";
export const stepIndex = (status: string): number => STEPS.findIndex((s) => s.key === stepOf(status));

/** An idea not started can be set aside with Not now (the api only sets those aside). */
export const canSetAside = (status: string): boolean => status === "brainstorm" || status === "planned";

type Citation = NonNullable<NonNullable<IdeaDetail["content"]>["dataCitations"]>[number];

export interface Fact {
  claim: string;
  mark: "?" | "✓" | "≈";
  tone: "warn" | "ok" | "plain";
  note: string;
  sourceUrl?: string;
}

/** A fact in plain words: checked, worked out, or no source found. The old "verified / inferred / AI estimated" words are gone. */
export function factOf(c: Citation, meId?: string): Fact {
  const src = c.source?.trim();
  // a person said it is true: "Confirmed by you" for the one looking, "Confirmed by <name>" for anyone else
  if (c.confirmedById) return { claim: c.claim, mark: "✓", tone: "ok", note: c.confirmedById === meId ? "Confirmed by you" : `Confirmed by ${c.confirmedByName?.trim() || "a teammate"}`, sourceUrl: c.sourceUrl };
  if (c.confidence === "verified") return { claim: c.claim, mark: "✓", tone: "ok", note: src ? `Checked: ${src}` : "Checked", sourceUrl: c.sourceUrl };
  if (c.confidence === "inferred") return { claim: c.claim, mark: "≈", tone: "plain", note: src ? `Worked out from ${src}` : "Worked out from what Peakhour knows", sourceUrl: c.sourceUrl };
  return { claim: c.claim, mark: "?", tone: "warn", note: src ? `Not checked: ${src}` : "No source found", sourceUrl: c.sourceUrl };
}

/** The facts to show: the draft's own list, or (before a draft) the outline's key points that carry a claim. */
export function factsOf(idea: IdeaDetail, meId?: string): Fact[] {
  const fromDraft = idea.content?.dataCitations;
  if (fromDraft?.length) return fromDraft.map((c) => factOf(c, meId));
  return (idea.brief?.keyDataPoints ?? []).filter((p): p is Exclude<typeof p, string> => typeof p !== "string").map((c) => factOf(c));
}

/** Lines that have no source: they need the owner before the draft goes out. */
export const unsourced = (facts: readonly Fact[]): Fact[] => facts.filter((f) => f.mark === "?");

/** "Strong", "Good" or "Weak" for the idea's score out of 10. */
export const strengthWord = (score: number): string => (score >= 8 ? "Strong" : score >= 5 ? "Good" : "Weak");

/** "Holiday: Christmas, 25 Dec", or the plain origin ("News", "Your idea"). */
export function cameFrom(idea: Pick<IdeaDetail, "origin" | "source" | "forEvent">): string {
  // an origin the page does not know yet (the api may add one) reads as "Plan", never as "undefined"
  const label = ORIGIN_LABEL[originOf({ origin: idea.origin, source: idea.source })] ?? "Plan";
  if (idea.forEvent) {
    // the key is "<name>|<month>" and the name may hold a "|" itself: the month is after the LAST one
    const cut = idea.forEvent.key.lastIndexOf("|");
    const name = cut > 0 ? idea.forEvent.key.slice(0, cut) : idea.forEvent.key;
    const m = idea.forEvent.date && /^\d{4}-(\d{2})-(\d{2})$/.exec(idea.forEvent.date);
    return `${label}: ${name}${m ? `, ${Number(m[2])} ${MONTH_SHORT[Number(m[1])]}` : ""}`;
  }
  return label;
}

/** "Newsletter · gift guide": the kind of writing, from the format and the content type. */
export const FORMAT_WORD: Record<string, string> = { newsletter: "Newsletter", article: "Article", pr: "Press release", advertorial: "Paid article" };
