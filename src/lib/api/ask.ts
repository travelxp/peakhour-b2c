import { api } from "@/lib/api";
import { cardActionFor } from "@/lib/ask-card-actions";
import { readActions, type AskActionLink } from "@/lib/ask-action-links";
import { isSameSitePath } from "@/lib/same-site-path";

/**
 * The Ask Peakhour tool-output contract, read in ONE place (Phase 4, K9). The thread routes, labels and examples are hooks in `use-ask-threads.ts`;
 * the chip words are `toolChipLabel` in `ask-tool-label.ts` (the api's labels, no table here).
 *
 * Tool output envelope (every helper): `{ label, data, source: { label, href }, asOf, window }` or `{ label, notAvailable: { reason, connectHref? } }`.
 * `followups` tool output: `{ questions: string[] }`. action card output (it carries `confirm`): `{ kind, title, body, confirm: { route, method, body, minRole }, cost? }`.
 *
 * Everything read from a tool output here is defensive: the output is model-adjacent data and old threads hold the pre-K0 shapes.
 */

export interface AskSource {
  label: string;
  href: string;
}

export type AskOutput =
  | { type: "answer"; label: string | null; source: AskSource | null; asOf: string | null; window: string | null; cards: AskActionCard[]; actions: AskActionLink[] }
  | { type: "notAvailable"; label: string | null; reason: string; connectHref: string | null }
  | { type: "followups"; questions: string[] }
  | { type: "action_card"; card: AskActionCard }
  | { type: "other" };

export type AskRole = "viewer" | "editor" | "admin" | "owner";
export type AskMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export interface AskActionCard {
  kind: string;
  title: string;
  body: string;
  confirm: { route: string; method: AskMethod; body?: unknown; minRole: AskRole };
  /** Peaks the confirm costs; absent or 0 means free. */
  cost: number | null;
  /** Where this card sits in its tool output's `cards` (the api keys the n-th card `<toolCallId>.<n>`). Absent for a card that is the output itself. */
  index?: number;
  /** The api's courtesy: false when the asking member's role is below `confirm.minRole`. The route still checks; the app checks too. */
  canConfirm?: boolean;
  /** The api's sentence for a member who cannot confirm. */
  roleNotice?: string | null;
  /** An app path to open beside (or instead of) Confirm. */
  openHref?: string | null;
  /** The client allowlist's verb for this kind, or null: the card then draws read-only, with no Confirm. */
  verb: string | null;
}

const ROLE_RANK: Record<string, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };
const METHODS = new Set<string>(["POST", "PUT", "PATCH", "DELETE"]);

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/** Only same-site paths and http(s) links are ever opened from a tool output. */
export function safeHref(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (s.startsWith("/")) return isSameSitePath(s) ? s : null;
  return /^https?:\/\//i.test(s) ? s : null;
}

/** Whether a member's role meets a card's minimum. An unknown role never does. */
export function roleAtLeast(role: string | null | undefined, min: string): boolean {
  const have = role ? ROLE_RANK[role] : undefined;
  const need = ROLE_RANK[min];
  if (have === undefined || need === undefined) return false;
  return have >= need;
}

export function readActionCard(o: Record<string, unknown>): AskActionCard | null {
  const title = str(o.title);
  const confirm = o.confirm as Record<string, unknown> | undefined;
  if (!title || !confirm || typeof confirm !== "object") return null;
  const route = str(confirm.route);
  const method = typeof confirm.method === "string" ? confirm.method.toUpperCase() : "";
  const minRole = str(confirm.minRole);
  if (!route || !METHODS.has(method) || !minRole || !(minRole in ROLE_RANK)) return null;
  const kind = str(o.kind) ?? "action_card";
  const verb = cardActionFor(kind, method, route, confirm.body)?.verb ?? null;
  const cost = typeof o.cost === "number" ? o.cost : o.cost && typeof o.cost === "object" && typeof (o.cost as { peaks?: unknown }).peaks === "number" ? (o.cost as { peaks: number }).peaks : null;
  const openHref = isSameSitePath(o.openHref) ? o.openHref : null;
  return { kind, verb, canConfirm: o.canConfirm !== false, roleNotice: str(o.roleNotice), openHref, title, body: str(o.body) ?? "", confirm: { route, method: method as AskMethod, body: confirm.body, minRole: minRole as AskRole }, cost: cost && cost > 0 ? cost : null };
}

/** Reads one tool output into the part of the contract it carries. Unknown shapes are "other": the answer's words carry them. */
export function readOutput(raw: unknown): AskOutput {
  if (!raw || typeof raw !== "object") return { type: "other" };
  const o = raw as Record<string, unknown>;
  if (typeof o.kind === "string" && o.confirm && typeof o.confirm === "object") {
    const card = readActionCard(o);
    return card ? { type: "action_card", card } : { type: "other" };
  }
  // The api's `followups` tool answers `{ label, followups: [...] }`; `questions` is the model's own argument name, read too.
  const asked = Array.isArray(o.followups) ? o.followups : Array.isArray(o.questions) ? o.questions : null;
  if (asked) {
    const questions = asked.filter((q): q is string => typeof q === "string" && q.trim().length > 0).map((q) => q.trim());
    return { type: "followups", questions };
  }
  const label = str(o.label);
  const na = o.notAvailable as Record<string, unknown> | undefined;
  if (na && typeof na === "object") {
    return { type: "notAvailable", label, reason: str(na.reason) ?? "This is not available right now.", connectHref: safeHref(na.connectHref) };
  }
  const s = o.source as Record<string, unknown> | undefined;
  const href = s && typeof s === "object" ? safeHref(s.href) : null;
  if (label || href || Array.isArray(o.cards) || Array.isArray(o.actions)) {
    return {
      type: "answer",
      label,
      source: href ? { label: str(s?.label) ?? label ?? "Source", href } : null,
      asOf: str(o.asOf),
      window: str(o.window) ?? str((o.window as { label?: unknown } | null | undefined)?.label),
      actions: readActions(o.actions),
      cards: Array.isArray(o.cards)
        ? o.cards.flatMap((c, index) => {
            const card = c && typeof c === "object" ? readActionCard(c as Record<string, unknown>) : null;
            return card ? [{ ...card, index }] : [];
          })
        : [],
    };
  }
  return { type: "other" };
}

/** The name of a tool part (`tool-<name>` or `dynamic-tool`). */
export function toolNameOf(p: { type: string; toolName?: string }): string {
  return p.type === "dynamic-tool" ? (p.toolName ?? "tool") : p.type.slice("tool-".length);
}

/** Runs a card's confirm through the same route the page itself would call. The api re-checks the role: this is never the gate. */
export function runConfirm(card: AskActionCard): Promise<unknown> {
  const { route, method, body } = card.confirm;
  // Defence in depth: the card only offers Confirm with a verb, but the runner checks the allowlist again.
  if (!cardActionFor(card.kind, method, route, body)) return Promise.reject(new Error("This action cannot be run from Ask."));
  switch (method) {
    case "POST":
      return api.post<unknown>(route, body ?? {});
    case "PUT":
      return api.put<unknown>(route, body ?? {});
    case "PATCH":
      return api.patch<unknown>(route, body ?? {});
    case "DELETE":
      return api.delete<unknown>(route);
  }
}
