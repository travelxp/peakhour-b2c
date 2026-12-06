import { api } from "@/lib/api";
import { cardActionFor } from "@/lib/ask-card-actions";

/**
 * The Ask Peakhour contract, in ONE place (Phase 4, K9). K0 owns the api side; if its final names differ, change them here and nowhere else.
 *
 * Tool output envelope (every helper): `{ label, data, source: { label, href }, asOf, window }` or `{ label, notAvailable: { reason, connectHref? } }`.
 * `followups` tool output: `{ questions: string[] }`. action card output (it carries `confirm`): `{ kind, title, body, confirm: { route, method, body, minRole }, cost? }`.
 * Thread routes: `PATCH /v1/ask/threads/:id { title }`, `DELETE /v1/ask/threads/:id`, `POST /v1/ask/threads/:id/feedback { messageId, value }`.
 *
 * Everything read from a tool output here is defensive: the output is model-adjacent data and old threads hold the pre-K0 shapes.
 */

export interface AskSource {
  label: string;
  href: string;
}

export type AskOutput =
  | { type: "answer"; label: string | null; source: AskSource | null; asOf: string | null; window: string | null }
  | { type: "notAvailable"; label: string | null; reason: string; connectHref: string | null }
  | { type: "followups"; questions: string[] }
  | { type: "action_card"; card: AskActionCard }
  | { type: "other" };

export type AskRole = "viewer" | "member" | "admin" | "owner";
export type AskMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export interface AskActionCard {
  kind: string;
  title: string;
  body: string;
  confirm: { route: string; method: AskMethod; body?: unknown; minRole: AskRole };
  /** Peaks the confirm costs; absent or 0 means free. */
  cost: number | null;
  /** The client allowlist's verb for this kind, or null: the card then draws read-only, with no Confirm. */
  verb: string | null;
}

const ROLE_RANK: Record<string, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };
const METHODS = new Set<string>(["POST", "PUT", "PATCH", "DELETE"]);

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/** Only same-site paths and http(s) links are ever opened from a tool output. */
export function safeHref(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  if (s.startsWith("/") && !s.startsWith("//")) return s;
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
  const verb = cardActionFor(kind, method, route)?.verb ?? null;
  const cost = typeof o.cost === "number" ? o.cost : o.cost && typeof o.cost === "object" && typeof (o.cost as { peaks?: unknown }).peaks === "number" ? (o.cost as { peaks: number }).peaks : null;
  return { kind, verb, title, body: str(o.body) ?? "", confirm: { route, method: method as AskMethod, body: confirm.body, minRole: minRole as AskRole }, cost: cost && cost > 0 ? cost : null };
}

/** Reads one tool output into the part of the contract it carries. Unknown shapes are "other": the answer's words carry them. */
export function readOutput(raw: unknown): AskOutput {
  if (!raw || typeof raw !== "object") return { type: "other" };
  const o = raw as Record<string, unknown>;
  if (typeof o.kind === "string" && o.confirm && typeof o.confirm === "object") {
    const card = readActionCard(o);
    return card ? { type: "action_card", card } : { type: "other" };
  }
  if (Array.isArray(o.questions)) {
    const questions = o.questions.filter((q): q is string => typeof q === "string" && q.trim().length > 0).map((q) => q.trim());
    return { type: "followups", questions };
  }
  const label = str(o.label);
  const na = o.notAvailable as Record<string, unknown> | undefined;
  if (na && typeof na === "object") {
    return { type: "notAvailable", label, reason: str(na.reason) ?? "This is not available right now.", connectHref: safeHref(na.connectHref) };
  }
  const s = o.source as Record<string, unknown> | undefined;
  const href = s && typeof s === "object" ? safeHref(s.href) : null;
  if (label || href) {
    return {
      type: "answer",
      label,
      source: href ? { label: str(s?.label) ?? label ?? "Source", href } : null,
      asOf: str(o.asOf),
      window: str(o.window),
    };
  }
  return { type: "other" };
}

/** Before K0 every tool shipped without a label; these keep old threads and unlabelled tools readable. A new helper needs no entry. */
const FALLBACK_LABELS: Record<string, string> = {
  gsc_search_digest: "Checking search performance",
  gsc_action_worklist: "Finding SEO actions",
  gsc_site_health: "Checking index health",
  gsc_top_queries: "Reading top search queries",
  ga4_conversion_funnel: "Reading website traffic",
  ga4_top_pages: "Reading top pages",
  ga4_acquisition_channels: "Reading traffic sources",
  ga4_run_report: "Running a custom GA4 report",
  presence_places: "Reading your listings",
  presence_reviews: "Reading your reviews",
  presence_insights: "Reading how customers used your listing",
  presence_waiting: "Checking what is waiting for you",
  propose_listing_change: "Preparing a change for you to approve",
  followups: "Suggesting what to ask next",
};

/** The chip text: the output's own `label` once it has arrived, else the fallback map, else the tool name made readable. */
export function toolChipLabel(toolName: string, output: unknown): string {
  const fromOutput = output && typeof output === "object" ? str((output as Record<string, unknown>).label) : null;
  if (fromOutput) return fromOutput;
  return FALLBACK_LABELS[toolName] ?? toolName.replace(/_/g, " ");
}

/** The name of a tool part (`tool-<name>` or `dynamic-tool`). */
export function toolNameOf(p: { type: string; toolName?: string }): string {
  return p.type === "dynamic-tool" ? (p.toolName ?? "tool") : p.type.slice("tool-".length);
}

export const askThreadsApi = {
  rename: (threadId: string, title: string) => api.patch<{ threadId?: string; title?: string }>(`/v1/ask/threads/${encodeURIComponent(threadId)}`, { title }),
  remove: (threadId: string) => api.delete<unknown>(`/v1/ask/threads/${encodeURIComponent(threadId)}`),
  /** Marks a card confirmed on the thread (K0 route: 204). The action already ran, so a failure here is never shown. */
  cardConfirmed: (threadId: string, toolCallId: string) =>
    api.post<unknown>(`/v1/ask/threads/${encodeURIComponent(threadId)}/cards/${encodeURIComponent(toolCallId)}/confirmed`, {}),
  feedback: (threadId: string, messageId: string, value: "up" | "down") =>
    api.post<unknown>(`/v1/ask/threads/${encodeURIComponent(threadId)}/feedback`, { messageId, value }),
};

/** Runs a card's confirm through the same route the page itself would call. The api re-checks the role: this is never the gate. */
export function runConfirm(card: AskActionCard): Promise<unknown> {
  const { route, method, body } = card.confirm;
  // Defence in depth: the card only offers Confirm with a verb, but the runner checks the allowlist again.
  if (!cardActionFor(card.kind, method, route)) return Promise.reject(new Error("This action cannot be run from Ask."));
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
