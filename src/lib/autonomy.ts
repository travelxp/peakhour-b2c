/**
 * Settings > Autonomy: the shared logic of the one page that owns every agent's dial, budget and limits (Console redesign, rule E10).
 *
 * The dial has four steps for the merchant (Watch, Suggest, Ask me first, On its own). Each part of Peakhour keeps its own scale on the wire,
 * so this file maps between them and decides what is a RAISE (which asks first, and takes an owner or admin) and what an Emergency stop touches.
 * No endpoint is called here: the page reads and writes through the existing hooks.
 */
import type { AutonomyLevel as CommerceLevel } from "@/hooks/use-commerce-autonomy";
import type { AutonomyLevel as GrowthLevel } from "@/lib/api/growth-v2";

export type Dial = "watch" | "suggest" | "ask" | "own";

export const DIAL_STEPS: ReadonlyArray<{ value: Dial; label: string }> = [
  { value: "watch", label: "Watch" },
  { value: "suggest", label: "Suggest" },
  { value: "ask", label: "Ask me first" },
  { value: "own", label: "On its own" },
];

export function dialLabel(d: Dial): string {
  return DIAL_STEPS.find((s) => s.value === d)?.label ?? d;
}

const RANK: Record<Dial, number> = { watch: 0, suggest: 1, ask: 2, own: 3 };

/** True when moving from `from` to `to` lets the agent do more without asking. */
export function isRaise(from: Dial, to: Dial): boolean {
  return RANK[to] > RANK[from];
}

/** The one step that is confirmed with a list of what the agent may now do. */
export function raisesToOwn(from: Dial, to: Dial): boolean {
  return to === "own" && from !== "own";
}

/**
 * Whether a button the api gates by role should be pressable: `min` is the lowest role the api accepts. An unknown role (not loaded yet) is NOT blocked here: the api still
 * refuses with a sentence, and a button must not flash disabled while the role loads. The disabled state is for the person who is known to lack the role.
 */
export function mayAct(role: string | null | undefined, min: "editor" | "admin"): boolean {
  if (role == null) return true;
  const rank: Record<string, number> = { viewer: 10, editor: 20, admin: 30, owner: 40 };
  return (rank[role] ?? 0) >= rank[min]!;
}

/** The sentence shown beside a button the person's role cannot press (it is shown disabled, with the reason). */
export const ROLE_REASON = { editor: "Only an editor, admin or owner can do this.", admin: "Only an owner or admin can do this." } as const;

/** Raising autonomy or spend takes an owner or admin; anyone may lower or pause (rule E10). */
export function canRaiseAutonomy(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

// -- Commerce: observe / recommend / approve / autonomous ------------------------------------------------------------

const COMMERCE_TO_DIAL: Record<CommerceLevel, Dial> = { observe: "watch", recommend: "suggest", approve: "ask", autonomous: "own" };
const DIAL_TO_COMMERCE: Record<Dial, CommerceLevel> = { watch: "observe", suggest: "recommend", ask: "approve", own: "autonomous" };

export const commerceToDial = (l: CommerceLevel): Dial => COMMERCE_TO_DIAL[l] ?? "suggest";
export const dialToCommerce = (d: Dial): CommerceLevel => DIAL_TO_COMMERCE[d];

/**
 * Growth: the engine earns its own level (L0 reads, L1 proposes every change, L2 acts within the plan, L3 also raises spend), so
 * the dial only SHOWS it. L2 and L3 both read "On its own"; L3 says so in the hint.
 */
export function growthToDial(l: GrowthLevel): Dial {
  return l === 0 ? "watch" : l === 1 ? "ask" : "own";
}

// -- The agents ----------------------------------------------------------------------------------------------------------

export type AgentKey = "growth" | "pricing" | "merchandising" | "assistant" | "content" | "inbox";

export interface AgentMeta {
  key: AgentKey;
  name: string;
  /** Where the work of this agent is seen, linked from the card. */
  open: { label: string; href: string };
  /** What the current dial step means for this agent (shown under the dial). */
  hint: (d: Dial) => string;
}

export const AGENTS: ReadonlyArray<AgentMeta> = [
  {
    key: "growth",
    name: "Growth ads",
    open: { label: "Open Decisions", href: "/dashboard/growth/decisions" },
    hint: (d) =>
      d === "watch" ? "Reads your ad data and reports. Never spends."
      : d === "suggest" ? "Suggests budget moves and new ads."
      : d === "ask" ? "Proposes budget moves and new ads; you approve each one."
      : "Moves budget between channels within your ceiling and pauses weak campaigns. Every move can be undone.",
  },
  {
    key: "pricing",
    name: "Commerce pricing",
    open: { label: "Open Pricing", href: "/dashboard/commerce/pricing" },
    hint: (d) =>
      d === "watch" ? "Watches prices and reports. Proposes nothing."
      : d === "suggest" ? "Suggests price tests for you to start."
      : d === "ask" ? "Stages a price change; one tap to apply it."
      : "Changes prices on your store without asking, inside the limits below.",
  },
  {
    key: "merchandising",
    name: "Commerce merchandising",
    open: { label: "Open Products", href: "/dashboard/commerce/products" },
    hint: (d) =>
      d === "watch" ? "Watches your catalogue and reports."
      : d === "suggest" ? "Suggests listing, copy and collection changes."
      : d === "ask" ? "Stages each change; one tap to apply it."
      : "Reorders collections and features best sellers on its own.",
  },
  {
    key: "assistant",
    name: "Shopper assistant",
    open: { label: "Open Shopper assistant", href: "/dashboard/commerce/assistant" },
    hint: (d) =>
      d === "watch" ? "Reads shopper chats and reports. Does not answer."
      : d === "suggest" ? "Drafts an answer for your team to send."
      : d === "ask" ? "Stages each answer for one tap."
      : "Answers shoppers on your store and WhatsApp by itself, and hands over to Support when it should.",
  },
  {
    key: "content",
    name: "Content auto-write",
    open: { label: "Open Needs your OK", href: "/dashboard/content/needs-ok" },
    hint: () => "Writes drafts for the jobs you turn on, up to your monthly Peaks budget. Nothing is published until you approve it.",
  },
  {
    key: "inbox",
    name: "Inbox replies",
    open: { label: "Open Inbox", href: "/dashboard/inbox" },
    hint: (d) => (d === "watch" ? "Paused: the assistant does not reply to anyone." : "Drafts a reply for each message; your team sends it."),
  },
];

// -- Limits (what the api can hold) -------------------------------------------------------------------------------------

/** A whole percent from 0 to 100, or null when what was typed is not one. */
export function parsePercent(text: string): number | null {
  const t = text.trim().replace(/%$/, "").trim();
  if (!/^\d{1,3}(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}

/** A whole number of 0 or more up to `max`, or null. */
export function parseCount(text: string, max = 1000): number | null {
  const t = text.trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= max ? n : null;
}

/** A positive amount (a spend ceiling), commas allowed, or null. */
export function parseAmountText(text: string): number | null {
  const t = text.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
}

// -- The Emergency stop -------------------------------------------------------------------------------------------------

export interface StopFacts {
  /** Names of the ad platforms that are connected (for "paused on Instagram, Facebook ..."), or null when unknown. */
  adPlatforms: string[] | null;
  /** Whether the Commerce store could be read: its kill switch is only offered when it can. */
  commerce: boolean;
  /** Whether the shopper assistant pause could be read. */
  assistant: boolean;
  /** Content auto-write jobs that are on now (labels), or null when unknown. */
  contentJobs: string[] | null;
}

export interface StopLine {
  agent: AgentKey | "commerce";
  text: string;
  /** A link beside the line ("Inbox", "Calendar"). */
  link?: { label: string; href: string };
}

/** Exactly what the stop does, one line per part. Every line states what is NOT touched where that matters. */
export function stopLines(f: StopFacts): StopLine[] {
  const lines: StopLine[] = [];
  lines.push({
    agent: "growth",
    text: f.adPlatforms && f.adPlatforms.length > 0
      ? `Growth ads: every live campaign on ${joinNames(f.adPlatforms)} is paused and no new ad starts. Ad spend stops within a few minutes.`
      : "Growth ads: every live campaign is paused and no new ad starts. Ad spend stops within a few minutes.",
  });
  if (f.commerce) {
    lines.push({ agent: "commerce", text: "Commerce pricing and merchandising: no price or collection changes. Prices stay as they are now. Drafts and suggestions still appear." });
  }
  if (f.assistant) {
    lines.push({
      agent: "assistant",
      text: "Shopper assistant and Inbox replies: no answers or drafted replies are sent to shoppers. New chats wait for your team in the Inbox.",
      link: { label: "Inbox", href: "/dashboard/inbox" },
    });
  }
  lines.push({
    agent: "content",
    text:
      f.contentJobs && f.contentJobs.length > 0
        ? `Content auto-write: ${joinNames(f.contentJobs)} ${f.contentJobs.length === 1 ? "is" : "are"} turned off, so no new drafts are written. Posts Peakhour scheduled by itself that have not gone out yet are cancelled; posts you scheduled yourself stay in the Calendar. Every channel set to Post by itself goes back to Ask me first. You turn each job back on in its card below.`
        : "Content auto-write: no job is on, so no new drafts are written. Posts Peakhour scheduled by itself that have not gone out yet are cancelled; posts you scheduled yourself stay in the Calendar. Every channel set to Post by itself goes back to Ask me first.",
    link: { label: "Calendar", href: "/dashboard/calendar" },
  });
  return lines;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export type StopPart = "growth" | "commerce" | "assistant" | "content";

export interface StopOutcome {
  part: StopPart;
  ok: boolean;
  /** Content only: how many posts Peakhour had scheduled by itself that the stop cancelled. */
  cancelled?: number;
  /** Content only: how many channels were on Post by itself and were set back to Ask me first. */
  channelsSetToAsk?: number;
}

/** "2 channels were set back to Ask me first." Empty when none were on Post by itself. */
export function channelsSetBackSentence(n: number | undefined): string {
  if (!n || n < 1) return "";
  return n === 1 ? "1 channel was set back to Ask me first." : `${n} channels were set back to Ask me first.`;
}

/** "3 posts Peakhour had scheduled by itself were cancelled." Empty when none were. */
export function cancelledSentence(n: number | undefined): string {
  if (!n || n < 1) return "";
  return n === 1 ? "1 post Peakhour had scheduled by itself was cancelled." : `${n} posts Peakhour had scheduled by itself were cancelled.`;
}

/** One sentence for the toast after the stop: what stopped and what did not (never "stopped" when a part failed). */
export function stopSummary(results: StopOutcome[]): { tone: "ok" | "partial" | "failed"; text: string } {
  const failed = results.filter((r) => !r.ok).map((r) => PART_NAME[r.part]);
  if (results.length === 0) return { tone: "failed", text: "Nothing was stopped." };
  const cancelled = results.reduce((n, r) => n + (r.ok ? (r.cancelled ?? 0) : 0), 0);
  const setBack = results.reduce((n, r) => n + (r.ok ? (r.channelsSetToAsk ?? 0) : 0), 0);
  const said = [cancelledSentence(cancelled), channelsSetBackSentence(setBack)].filter(Boolean).join(" ");
  if (failed.length === 0) return { tone: "ok", text: `Everything is stopped. ${said ? `${said} ` : ""}Start each agent again from its card below.` };
  if (failed.length === results.length) return { tone: "failed", text: "Nothing could be stopped. Try again." };
  return { tone: "partial", text: `Stopped, except ${joinNames(failed)}. ${said ? `${said} ` : ""}Try again for ${failed.length === 1 ? "that one" : "those"}.` };
}

const PART_NAME: Record<StopPart, string> = {
  growth: "Growth ads",
  commerce: "Commerce",
  assistant: "the Shopper assistant",
  content: "Content auto-write",
};

/** The status line above the Emergency stop button. */
export function stopStatus(s: { adsHalted: boolean | null; killSwitch: boolean | null; aiPaused: boolean | null }): { running: boolean; title: string } {
  const known = [s.adsHalted, s.killSwitch, s.aiPaused].filter((v): v is boolean => v !== null);
  if (known.length === 0) return { running: true, title: "Status unknown" };
  const stopped = known.filter(Boolean).length;
  if (stopped === 0) return { running: true, title: "Everything is running" };
  if (stopped === known.length) return { running: false, title: "Everything is stopped" };
  return { running: true, title: "Partly stopped" };
}
