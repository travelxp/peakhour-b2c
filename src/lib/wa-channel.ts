/**
 * WhatsApp channel pages (Content > WhatsApp): the shapes of `GET /v1/meta/whatsapp/message-list` and `/results`, and the words and filters the
 * three pages (the page, the message list, one message) draw from them. Pure, so every state is asserted without a screen.
 */

export type MessageKind = "service" | "offer" | "sign_in";
export type LanguageState = "approved" | "waiting" | "refused" | "paused" | "disabled" | "draft" | "not_sent";
export type NextKind = "fix" | "write_new" | "waiting" | "add_language" | "finish" | "peakhour";

export interface LanguageVersion {
  language: string;
  languageName: string;
  state: LanguageState;
  reason: string | null;
  id?: string;
}

export interface MessageRow {
  key: string;
  source: "peakhour" | "yours";
  name: string;
  title: string;
  kind: MessageKind;
  snippet: string | null;
  languages: LanguageVersion[];
  usedIn: string | null;
  flags: { needs: boolean; meta: boolean; ready: boolean; draft: boolean };
  bucket: "needs" | "meta" | "ready" | "draft";
  next: { kind: NextKind; label: string; id?: string };
  editable: boolean;
  problem: string | null;
  changedBy: string | null;
  changedAt: string | null;
}

export interface MessageList {
  connected: boolean;
  rows: MessageRow[];
  total: number;
  languageVersions: number;
  counts: { needs: number; meta: number; ready: number; draft: number };
  peakhour: { ready: number; total: number };
  truncated: boolean;
}

export interface WaResults {
  window: { from: string; to: string };
  carts: { sent: number; cameBack: number };
  promos: { count: number; sent: number; orders: number };
  fee: { state: "ok"; minor: number; perMessageMinor: number | null; currency: string } | { state: "mixed_currency" } | { state: "none" };
}

export const WA_HOME = "/dashboard/content/whatsapp";
export const WA_TEMPLATES = "/dashboard/content/whatsapp/templates";
export const WA_NEW_MESSAGE = "/dashboard/content/whatsapp/templates/new";
export const waMessageHref = (id: string): string => `${WA_TEMPLATES}/${encodeURIComponent(id)}`;

export const KIND_LABEL: Record<MessageKind, string> = { service: "Service", offer: "Offer", sign_in: "Sign-in code" };
export const KIND_HELP: Record<MessageKind, string> = {
  service: "About an order or a question",
  offer: "Promotes something, only to shoppers who agreed",
  sign_in: "A code to sign in",
};
/** The api's three categories under the names a merchant uses. */
export const KIND_OF_CATEGORY: Record<"UTILITY" | "MARKETING" | "AUTHENTICATION", MessageKind> = { UTILITY: "service", MARKETING: "offer", AUTHENTICATION: "sign_in" };
export const CATEGORY_OF_KIND: Record<MessageKind, "UTILITY" | "MARKETING" | "AUTHENTICATION"> = { service: "UTILITY", offer: "MARKETING", sign_in: "AUTHENTICATION" };

/** Meta's own status words are not shown: each state has one plain word and a tone. */
export const STATE_WORD: Record<LanguageState, { word: string; tone: "ok" | "info" | "crit" | "high" | "med" }> = {
  approved: { word: "Ready", tone: "ok" },
  waiting: { word: "With Meta", tone: "info" },
  refused: { word: "Not approved", tone: "crit" },
  paused: { word: "Paused", tone: "high" },
  disabled: { word: "Disabled", tone: "crit" },
  draft: { word: "Draft", tone: "med" },
  not_sent: { word: "Not sent", tone: "med" },
};

/** "English · not approved", "Malayalam · with Meta": one line per language on the list. */
export function languageLine(l: LanguageVersion): string {
  if (l.state === "approved") return l.languageName;
  const word = l.state === "refused" ? "not approved" : l.state === "waiting" ? "with Meta" : l.state === "draft" ? "draft" : l.state === "not_sent" ? "not sent" : l.state;
  return `${l.languageName} · ${word}`;
}

export type FilterKey = "all" | "needs" | "meta" | "ready" | "draft";

export function filterChips(list: MessageList): Array<{ key: FilterKey; label: string; count: number }> {
  return [
    { key: "all", label: "All", count: list.total },
    { key: "needs", label: "Needs you", count: list.counts.needs },
    { key: "meta", label: "With Meta", count: list.counts.meta },
    { key: "ready", label: "Ready to send", count: list.counts.ready },
    { key: "draft", label: "Drafts", count: list.counts.draft },
  ];
}

/** The rows a chip and a search leave, in the api's order (blocked first). */
export function filterRows(rows: MessageRow[], filter: FilterKey, query: string): MessageRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter !== "all" && !r.flags[filter]) return false;
    if (!q) return true;
    return [r.title, r.name, r.snippet ?? "", r.usedIn ?? "", ...r.languages.map((l) => l.languageName)].some((s) => s.toLowerCase().includes(q));
  });
}

/** The line under the list: how many messages, in how many language versions. */
export function listFootnote(list: MessageList): string {
  const m = list.total === 1 ? "1 message" : `${list.total} messages`;
  const v = list.languageVersions === 1 ? "1 language version" : `${list.languageVersions} language versions`;
  return `${m} in ${v}.`;
}

/** One sentence about what is stopping, for the "Needs you" block: a count that reads right for one and many. */
export function needsHeadline(rows: MessageRow[]): string {
  const n = rows.filter((r) => r.flags.needs).length;
  return n === 1 ? "1 message is not going out" : `${n} messages are not going out`;
}

/** What "Needs you" lists: the blocked messages, each with the reason and the way out. */
export function needsRows(rows: MessageRow[]): Array<{ id: string; title: string; meta: string; verb: string; href: string }> {
  return rows
    .filter((r) => r.flags.needs)
    .map((r) => {
      const bad = r.languages.find((l) => l.state === "refused" || l.state === "paused" || l.state === "disabled" || l.state === "not_sent");
      const what =
        bad?.state === "paused"
          ? `Meta paused “${r.title}”`
          : bad?.state === "disabled"
            ? `Meta turned off “${r.title}”`
            : r.source === "peakhour"
              ? `Meta did not approve “${r.title}”`
              : `Meta refused “${r.title}”`;
      const own = r.source === "yours" && r.next.id;
      return {
        id: r.key,
        title: what,
        meta: r.problem ? `Meta said: ${r.problem}` : r.source === "peakhour" ? "Peakhour fixes and sends this again by itself." : "Open it to see why.",
        verb: own ? (bad?.state === "refused" ? "Fix the message" : "See the message") : "See the list",
        href: own ? waMessageHref(r.next.id!) : WA_TEMPLATES,
      };
    });
}

/** "₹3,970" from minor units, in the currency Meta bills in. */
export function feeText(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

/** "3 to 30 Nov" for the window the figures cover. */
export function windowText(w: { from: string; to: string }): string {
  const f = new Date(w.from);
  const t = new Date(w.to);
  const d = (x: Date, month: boolean) => x.toLocaleDateString("en-GB", month ? { day: "numeric", month: "short" } : { day: "numeric" });
  const sameMonth = f.getMonth() === t.getMonth() && f.getFullYear() === t.getFullYear();
  return `${d(f, !sameMonth)} to ${d(t, true)}`;
}

export const countText = (n: number): string => n.toLocaleString("en-IN");
