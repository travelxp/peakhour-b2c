import { fmtNum } from "@/lib/number-format";
/**
 * WhatsApp channel pages (Content > WhatsApp): the shapes of `GET /v1/meta/whatsapp/message-list` and `/results`, and the words and filters the
 * three pages (the page, the message list, one message) draw from them. Pure, so every state is asserted without a screen.
 */

export type MessageKind = "service" | "offer" | "sign_in";
export type LanguageState = "approved" | "waiting" | "refused" | "paused" | "disabled" | "draft" | "not_sent" | "stuck";
export type NextKind = "fix" | "write_new" | "waiting" | "add_language" | "finish" | "peakhour" | "reconnect" | "support";

export interface LanguageVersion {
  language: string;
  languageName: string;
  state: LanguageState;
  reason: string | null;
  id?: string;
  /** When this version last changed; a new language starts from the newest. */
  updatedAt?: string | null;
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
  flags: { needs: boolean; meta: boolean; ready: boolean; draft: boolean; /** Peakhour has not sent it yet, or is having trouble reaching Meta: nothing for the merchant to do */ working?: boolean };
  bucket: "needs" | "meta" | "working" | "ready" | "draft";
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
  counts: { needs: number; meta: number; ready: number; draft: number; working?: number };
  peakhour: { ready: number; total: number };
  hold?: "needs_reauth" | null;
  truncated: boolean;
}

export interface WaResults {
  window: { from: string; to: string };
  carts: { sent: number; cameBack: number };
  promos: { count: number; sent: number; orders: number };
  fee:
    | { state: "ok"; minor: number; perMessageMinor: number | null; currency: string }
    | { state: "partial"; minor: number; perMessageMinor: number | null; currency: string; unpriced: number }
    | { state: "mixed_currency" }
    | { state: "none" };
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
  not_sent: { word: "Not sent yet", tone: "high" },
  stuck: { word: "Can't send", tone: "crit" },
};

/** "English · not approved", "Malayalam · with Meta": one line per language on the list. */
export function languageLine(l: LanguageVersion): string {
  if (l.state === "approved") return l.languageName;
  const word = l.state === "refused" ? "not approved" : l.state === "waiting" ? "with Meta" : l.state === "draft" ? "draft" : l.state === "not_sent" ? "not sent yet" : l.state === "stuck" ? "can't send" : l.state;
  return `${l.languageName} · ${word}`;
}

export type FilterKey = "all" | "needs" | "meta" | "working" | "ready" | "draft";

export function filterChips(list: MessageList): Array<{ key: FilterKey; label: string; count: number }> {
  const working = list.counts.working ?? 0;
  return [
    { key: "all", label: "All", count: list.total },
    { key: "needs", label: "Needs you", count: list.counts.needs },
    { key: "meta", label: "With Meta", count: list.counts.meta },
    ...(working > 0 ? [{ key: "working" as const, label: "Peakhour is sending", count: working }] : []),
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
      const bad = r.languages.find((l) => l.state === "refused" || l.state === "paused" || l.state === "disabled" || l.state === "not_sent" || l.state === "stuck");
      const t = r.title;
      const what =
        r.next.kind === "reconnect"
          ? `Peakhour can't send “${t}” until you reconnect WhatsApp`
          : bad?.state === "paused"
            ? `Meta paused “${t}”`
            : bad?.state === "disabled"
              ? `Meta turned off “${t}”`
              : bad?.state === "stuck"
                ? `Peakhour could not send “${t}” to Meta`
                : bad?.state === "not_sent"
                  ? `“${t}” has not gone to Meta yet`
                  : r.source === "peakhour"
                    ? `Meta did not approve “${t}”`
                    : `Meta refused “${t}”`;
      const own = r.source === "yours" && r.next.id;
      const meta = r.source === "yours" ? (r.problem ? `Meta said: ${r.problem}` : "Open it to see why.") : (r.problem ?? "Peakhour is working on it.");
      const way =
        r.next.kind === "reconnect"
          ? { verb: "Reconnect WhatsApp", href: WA_HOME }
          : r.next.kind === "support"
            ? { verb: "Contact support", href: "/dashboard/support" }
            : own
              ? { verb: bad?.state === "refused" ? "Fix the message" : "See the message", href: waMessageHref(r.next.id!) }
              : { verb: "See the list", href: WA_TEMPLATES };
      return { id: r.key, title: what, meta, ...way };
    });
}

/** The line in an empty "Needs you": all ready only when they all are; otherwise what is still waiting, by name. */
export function nothingBlockedText(list: MessageList): string {
  const working = list.counts.working ?? 0;
  if (list.total > 0 && list.counts.ready === list.total && list.counts.meta === 0 && list.counts.draft === 0 && working === 0) return `All ${list.total} messages are ready to send.`;
  const rest: string[] = [];
  if (list.counts.meta > 0) rest.push(`${list.counts.meta} ${list.counts.meta === 1 ? "is" : "are"} with Meta`);
  if (working > 0) rest.push(`${working} ${working === 1 ? "is" : "are"} not sent to Meta yet, which Peakhour does for you`);
  if (list.counts.draft > 0) rest.push(`${list.counts.draft} ${list.counts.draft === 1 ? "is a draft" : "are drafts"}`);
  const ready = `${list.counts.ready} of ${list.total} messages ${list.counts.ready === 1 ? "is" : "are"} ready to send`;
  return rest.length ? `Nothing is blocked. ${ready}: ${rest.join(", ")}.` : list.total === 0 ? "You have no messages yet." : `Nothing is blocked. ${ready}.`;
}

/** "₹3,970" from minor units, in the currency Meta bills in. */
export function feeText(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

/** "3 to 30 Nov" for the window the figures cover. UTC, like the api's window, so a viewer's time zone cannot move a day or a month. */
export function windowText(w: { from: string; to: string }): string {
  const f = new Date(w.from);
  const t = new Date(w.to);
  const d = (x: Date, month: boolean) => x.toLocaleDateString("en-GB", month ? { day: "numeric", month: "short", timeZone: "UTC" } : { day: "numeric", timeZone: "UTC" });
  const sameMonth = f.getUTCMonth() === t.getUTCMonth() && f.getUTCFullYear() === t.getUTCFullYear();
  return `${d(f, !sameMonth)} to ${d(t, true)}`;
}

export const countText = (n: number): string => fmtNum(n);


/** `GET /v1/meta/whatsapp/number-health`: Meta's view of the business's own number, read at most every 6 hours and kept on the connection. */
export interface NumberHealth {
  connected: true;
  state: "ok" | "checking";
  quality: "GREEN" | "YELLOW" | "RED" | null;
  tier: string | null;
  /** Customers the number may start a chat with in 24 hours; null when Meta does not say, or there is no limit. */
  dailyLimit: number | null;
  unlimited: boolean;
  nameStatus: string | null;
  /** Meta flagged the number and has not lifted it. */
  flagged: boolean;
  checkedAt: string | null;
  /** Peakhour could not ask Meta just now, so this is the last answer. */
  refreshFailed: boolean;
}

const QUALITY_WORD = { GREEN: "High", YELLOW: "Medium", RED: "Low" } as const;
const QUALITY_MEANING = {
  GREEN: "Customers are not blocking or reporting your messages.",
  YELLOW: "Some customers are blocking or reporting your messages. Send fewer promos until it recovers.",
  RED: "Many customers are blocking or reporting your messages. Meta may cut your limit or stop the number.",
} as const;
const NAME_WORD: Record<string, string> = { APPROVED: "Name approved by Meta", PENDING_REVIEW: "Name is with Meta for review", DECLINED: "Meta declined the name", EXPIRED: "Name approval expired" };

/** The "Health of your number" tile in plain words. Pure. */
export function healthText(h: NumberHealth, now: Date = new Date()): { value: string; source: string } {
  const value = h.quality ? QUALITY_WORD[h.quality] : "Not rated yet";
  const limit = h.unlimited ? "No daily limit" : h.dailyLimit !== null ? `Up to ${new Intl.NumberFormat("en-IN").format(h.dailyLimit)} customers a day` : "Meta does not show the daily limit";
  const parts = [
    h.flagged ? "Meta has flagged this number." : null,
    h.quality ? QUALITY_MEANING[h.quality] : "Meta rates a number once it has sent enough messages.",
    `${limit}.`,
    h.nameStatus && NAME_WORD[h.nameStatus] ? `${NAME_WORD[h.nameStatus]}.` : null,
    h.refreshFailed && h.checkedAt ? `Meta could not be asked just now. Last checked ${checkedWhen(h.checkedAt, now)}.` : null,
  ];
  return { value, source: parts.filter(Boolean).join(" ") };
}

function checkedWhen(iso: string, now: Date): string {
  const hours = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 3_600_000));
  return hours < 1 ? "less than an hour ago" : hours < 48 ? `${hours} ${hours === 1 ? "hour" : "hours"} ago` : `${Math.round(hours / 24)} days ago`;
}

/** The store rows of Connection settings: storefronts only (a marketplace shop has no domain), "Shopify" or "WooCommerce" by name. */
export function storeRows(stores: ReadonlyArray<{ merchantId: string; platform: string; shopDomain: string | null }>): Array<{ id: string; domain: string; platformName: string }> {
  return stores.filter((s) => !!s.shopDomain).map((s) => ({ id: s.merchantId, domain: s.shopDomain!, platformName: s.platform === "woocommerce" ? "WooCommerce" : "Shopify" }));
}
