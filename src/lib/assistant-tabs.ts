/**
 * Commerce › Shopper assistant: the five tabs and the small decisions around them, with no DOM so each can be asserted.
 * Try it, Answers, Left to confirm, Knowledge base, Where it's on: kept in the address (`?tab=`), the first with none.
 */
import type { AssistantWhere } from "@/lib/assistant-where";
import { storeChatBadge, whatsappBadge } from "@/lib/assistant-where";
import type { StatusTone } from "@/components/console/status-pill";

export type AssistantTab = "try" | "answers" | "confirm" | "knowledge" | "where";

/** An address from before the rename: `?tab=questions` was "Questions it couldn't answer", now "Left to confirm". */
export const LEGACY_TAB: Record<string, AssistantTab> = { questions: "confirm" };

/** The tab an address names, whatever its age; null when it names none. */
export function tabFromParam(raw: string | null): AssistantTab | null {
  if (raw === null) return null;
  if (raw === "try" || raw === "answers" || raw === "confirm" || raw === "knowledge" || raw === "where") return raw;
  return LEGACY_TAB[raw] ?? null;
}

/** "46 saved answers", "1 saved answer" (the tab itself is "Knowledge base"; the old name is retired in sentences). */
export const answersCountLine = (n: number): string => `${n} saved ${n === 1 ? "answer" : "answers"}`;

/** The start of an answer's words for a one-line summary: whitespace folded, cut at a word, "…" when cut. */
export function excerptOf(text: string, max = 110): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, "")}\u2026`;
}

/**
 * The policy row whose words "What it knows" shows: the first ACTIVE row that names an active entry, preferring the row that applies to every market (no markets)
 * over one for a few. Null when no row qualifies (the card then says only the policy's status).
 */
export function pickPolicyRow<R extends { status: string; markets: string[]; activeEntryId?: string | null }>(rows: readonly R[] | undefined): (R & { activeEntryId: string }) | null {
  const live = (rows ?? []).filter((r): r is R & { activeEntryId: string } => r.status === "active" && typeof r.activeEntryId === "string" && r.activeEntryId !== "");
  return live.find((r) => r.markets.length === 0) ?? live[0] ?? null;
}

export interface OnForShoppers {
  tone: StatusTone;
  text: string;
}

/**
 * The pill beside the page's description: is the assistant answering shoppers right now. Drawn only from the api's one status ("Where it's on"): a status
 * not read says nothing (null), never "on" and never "off". Paused wins; any channel that answers makes it "On for shoppers".
 */
export function onForShoppers(where: AssistantWhere | undefined): OnForShoppers | null {
  const s = where?.assistantStatus ?? null;
  if (!s || s.status === null) return null;
  if (s.status === "paused") return { tone: "high", text: "Paused" };
  const store = where?.storeChat === true ? storeChatBadge(s) : null;
  const wa = whatsappBadge(s);
  if (store?.tone === "success" || wa.tone === "success") return { tone: "ok", text: "On for shoppers" };
  // a channel that could not be read is not a verdict: nothing is claimed either way. WhatsApp's own state not read (`whatsappConnected` null), or any channel drawn as "Not checked" with none
  // answering, says nothing: never "Not answering shoppers"
  if (s.whatsappConnected === null) return null;
  if (s.blockUnread.store || s.blockUnread.whatsapp) return null;
  if (wa.text === "Not checked" || store?.text === "Not checked") return null;
  return { tone: "high", text: "Not answering shoppers" };
}
