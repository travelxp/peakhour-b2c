/**
 * Connected accounts, one slim row per account (the Console page design, `#acct-accounts`): the words and the one main action of a row,
 * decided from the row the api sent. Pure, so the page stays markup. Nothing here calls the api.
 */
import { isRecoverableStatus, showsComingSoon } from "@/lib/integration-card-state";
import { resolveProvider, savedMetaPageId } from "@/lib/integrations-meta";
import { CONNECTION_WORDS, metaRefusal, type MetaPublishAnswer } from "@/lib/channel-connection";

export interface SyncState {
  lastOkAt?: string;
  lastFailedAt?: string;
  lastError?: string;
  /** Shopify: when the orders were last read in full. */
  ordersOkAt?: string;
  /** Shopify: an orders pass that failed and has not been answered by a later orders read. */
  ordersFailedAt?: string;
  ordersError?: string;
  /** The metric syncs (post figures), per channel, each answered by its own last good read (api `integrations/metrics-sync-status.ts`). */
  metrics?: Record<string, { lastOkAt?: string; lastFailedAt?: string; lastError?: string }>;
}

/**
 * "last synced <time> · last try failed <time>": the sync words of a row, from the ONE sync shape (A3-8/9/10). A passing failure no longer disappears; a failure older than the last
 * success is never sent. With no success on record and a failure: "not synced yet · last try failed <time>". Empty when the api sent nothing.
 */
export function syncWords(row: Pick<RowInput, "lastSyncAt" | "syncState">, formatSynced: (iso: string) => string): string[] {
  const s = row.syncState;
  // ★WHEN THE API SENT A SYNC STATE, ITS lastOkAt IS THE ONLY "last synced": `row.lastSyncAt` is the connection's other sync (catalog, orders), and pairing it with this failure could say "synced" after the failed try.
  const ok = s ? s.lastOkAt : row.lastSyncAt;
  const parts: string[] = [];
  if (s?.lastFailedAt) {
    const failed = `last try failed ${formatSynced(s.lastFailedAt)}${s.lastError ? ` (${s.lastError})` : ""}`;
    parts.push(ok ? `last synced ${formatSynced(ok)} · ${failed}` : `not synced yet · ${failed}`);
  } else if (ok) {
    parts.push(`synced ${formatSynced(ok)}`);
  }
  if (s?.ordersFailedAt) parts.push(`${s.ordersOkAt ? `orders read ${formatSynced(s.ordersOkAt)} · ` : ""}orders: last try failed ${formatSynced(s.ordersFailedAt)}${s.ordersError ? ` (${s.ordersError})` : ""}`);
  else if (s?.ordersOkAt) parts.push(`orders read ${formatSynced(s.ordersOkAt)}`);
  return parts;
}

/**
 * A3-18: what a channel page says beside its figures when the last try to read them failed. With a good read on record: "Your Instagram numbers have not updated since 12 Dec: <why>."
 * With none: "Your Instagram numbers did not update on 20 Dec: <why>." (never "not read yet": nothing says they were never read). `formatSynced` dates in the BUSINESS's zone; a date it cannot
 * format (empty) leaves its clause out. Null while the figures are fine or no read has been tried (the api sends a failure only while it is newer than that channel's last good read).
 */
export function metricsWords(state: SyncState | undefined, channel: string, name: string, formatSynced: (iso: string) => string): string | null {
  const m = state?.metrics?.[channel];
  if (!m?.lastFailedAt) return null;
  const okDay = m.lastOkAt ? formatSynced(m.lastOkAt) : "";
  const failedDay = formatSynced(m.lastFailedAt);
  const lead = okDay ? `Your ${name} numbers have not updated since ${okDay}` : failedDay ? `Your ${name} numbers did not update on ${failedDay}` : `Your ${name} numbers did not update`;
  return `${lead}${m.lastError ? `: ${m.lastError}` : ""}.`;
}

/** A day in the BUSINESS's time zone ("12 Dec"), never the person's or the browser's. Pure. */
export function formatSyncedInZone(iso: string, zone: string, locale?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { timeZone: zone, month: "short", day: "numeric" }).format(d);
}

/** The Google accounts whose status Peakhour reads live (the api stamps `lastCheckedAt` / `lastCheckOk` on them). */
export const GOOGLE_CHECKED_PROVIDERS: ReadonlySet<string> = new Set(["google_analytics", "google_search_console", "google_business_profile"]);

/**
 * When a Google account was last checked, in the BUSINESS's time zone, never the browser's: "08:15 today" for a check made today (the business's
 * today), "12 Dec, 08:15" for another day. 24-hour clock, as drawn. "" for a date it cannot read. `now` is injectable for tests.
 */
export function formatCheckedInZone(iso: string, zone: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(x);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  if (day(d) === day(now)) return `${time} today`;
  return `${new Intl.DateTimeFormat("en-GB", { timeZone: zone, month: "short", day: "numeric" }).format(d)}, ${time}`;
}

export interface RowInput {
  provider: string;
  name: string;
  description?: string;
  availability: string;
  connected: boolean;
  status?: string;
  lastError?: string;
  lastSyncAt?: string;
  /** Google accounts only (api `lastCheckedAt` / `lastCheckOk`): when the live status read last looked, and whether it answered. Absent = never checked. */
  lastCheckedAt?: string;
  lastCheckOk?: boolean;
  /** One shape for every sync (api `integrations/sync-state.ts`): when it last worked, when the last try failed (only while newer), and in a few words why. */
  syncState?: SyncState;
  account?: { name: string; extra?: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** The name a row shows. The Meta cards read as the apps a merchant knows, never as "Meta" (rule E5); every other row keeps the api's name. */
const ROW_NAMES: Record<string, string> = {
  facebook_pages: "Facebook",
  instagram: "Instagram",
  meta_ads: "Instagram and Facebook ads",
  whatsapp: "WhatsApp",
  linkedin_content: "LinkedIn",
  linkedin_ads: "LinkedIn ads",
};

export function rowName(row: Pick<RowInput, "provider" | "name">): string {
  return ROW_NAMES[row.provider] ?? row.name;
}

/**
 * The Facebook row where the login lists several Pages and none is chosen yet: posting, ads and messages are paused until it is.
 * Same test as the Pages picker, so the row and the picker never disagree.
 */
export function needsPageChoice(row: Pick<RowInput, "provider" | "connected" | "account">): boolean {
  if (row.provider !== "facebook_pages" || !row.connected) return false;
  const extra = row.account?.extra;
  const pages = Array.isArray(extra?.pages) ? extra.pages.filter((p: { pageId?: unknown }) => typeof p?.pageId === "string" && p.pageId !== "") : [];
  return pages.length > 1 && !savedMetaPageId(extra);
}

export type RowTone = "ok" | "high" | "med";

export interface RowStatus {
  tone: RowTone;
  label: string;
}

/** The pill: a word, never colour alone. A row that is simply not connected has no pill (its action says Connect). */
export function rowStatus(row: RowInput, metaPublish?: MetaPublishAnswer): RowStatus | null {
  if (isRecoverableStatus(row.status)) return { tone: "high", label: CONNECTION_WORDS.needs_reconnect };
  if (row.connected) {
    if (needsPageChoice(row)) return { tone: "high", label: CONNECTION_WORDS.needs_page };
    // The api's answer to "can a post be sent" (the shared rule, `lib/channel-connection.ts`): a Facebook or Instagram row whose login works but cannot post says why, in the words Create uses.
    const refused = metaRefusal(row.provider === "facebook_pages" ? metaPublish?.facebook : row.provider === "instagram" ? metaPublish?.instagram : undefined);
    // The api says there is no login for it ("no_login"): the same "Not connected" every page says, even though the list row looks connected (one answer, `providerConnection`).
    if (refused === "not_connected") return { tone: "med", label: CONNECTION_WORDS.not_connected };
    if (refused) return { tone: "high", label: CONNECTION_WORDS[refused] };
    // ★A GOOGLE ACCOUNT WHOSE LAST CHECK FAILED, OR THAT HAS NEVER BEEN CHECKED, IS "Status unknown", not "Connected" (drawn, owner 2026-12-23): the grant is fine as far as we know, but we cannot say it is working.
    if (GOOGLE_CHECKED_PROVIDERS.has(row.provider) && (row.lastCheckOk === false || !row.lastCheckedAt)) return { tone: "med", label: "Status unknown" };
    return { tone: "ok", label: "Connected" };
  }
  if (showsComingSoon(row.availability, row.status)) return { tone: "med", label: "Coming soon" };
  return null;
}

/** Whether the row has a working way to reconnect. Only Shopify can while its provider is coming soon (its install runs on Shopify's side). */
export function offersReconnect(row: Pick<RowInput, "provider" | "status" | "availability">): boolean {
  return isRecoverableStatus(row.status) && (row.availability !== "coming_soon" || resolveProvider(row.provider) === "shopify");
}

/** The one detail line under the name. `formatSynced` turns the last sync time into the merchant's own date. */
export function rowDetail(row: RowInput, formatSynced: (iso: string) => string, formatChecked?: (iso: string) => string): string {
  if (isRecoverableStatus(row.status)) {
    if (!offersReconnect(row)) {
      const why = `${rowName(row)} needs reconnecting, but isn't open for new connections yet. Contact support and we'll restore it.`;
      return row.lastError ? `${why} ${row.lastError}` : why;
    }
    return row.lastError || "Sign in again to keep it working.";
  }
  if (row.connected) {
    if (needsPageChoice(row)) return "Choose the Page this business uses. Posting, ads and messages are paused until you do.";
    const email = typeof row.account?.extra?.email === "string" ? row.account.extra.email : "";
    const parts = [row.account?.name, email, ...syncWords(row, formatSynced)].filter((p): p is string => !!p);
    // Google accounts: "Last checked 08:15 today" (lower case after another part, as drawn), in the business's zone. Nothing when it has never been checked.
    const checked = GOOGLE_CHECKED_PROVIDERS.has(row.provider) && row.lastCheckedAt && formatChecked ? formatChecked(row.lastCheckedAt) : "";
    if (checked) parts.push(parts.length > 0 ? `last checked ${checked}` : `Last checked ${checked}`);
    return parts.join(" · ") || "Connected";
  }
  if (showsComingSoon(row.availability, row.status)) return "Coming soon";
  return row.description ?? "";
}

export type RowAction =
  | { kind: "reconnect" }
  | { kind: "connect" }
  | { kind: "link"; href: string; label: string }
  | { kind: "none" };

const CHANNEL_LINKS: Record<string, string> = { linkedin_content: "/dashboard/content/linkedin" };
const CAMPAIGNS = "/dashboard/growth/campaigns";

/** The one main action. A connected row may also have Manage, which is separate (everything the old box held lives under it). */
export function rowAction(row: RowInput, metaPublish?: MetaPublishAnswer): RowAction {
  if (isRecoverableStatus(row.status)) return offersReconnect(row) ? { kind: "reconnect" } : { kind: "none" };
  if (row.connected) {
    // A Pages / Instagram card whose login has no Pages permission (a WhatsApp or ads login): its fix is a fresh Meta sign-in that asks for Pages, so it has a Connect button (same sign-in as an unconnected card).
    const key = row.provider === "facebook_pages" ? "facebook" : row.provider === "instagram" ? "instagram" : null;
    if (key && metaRefusal(metaPublish?.[key]) === "needs_pages_login") return { kind: "connect" };
    const channel = CHANNEL_LINKS[row.provider];
    if (channel) return { kind: "link", href: channel, label: "Open channel" };
    if (row.provider.endsWith("_ads")) return { kind: "link", href: CAMPAIGNS, label: "Open Campaigns" };
    return { kind: "none" };
  }
  if (showsComingSoon(row.availability, row.status)) return { kind: "none" };
  // Whatever the status says: the Meta cards share one login, so a card that is not connected can carry the login's own "active"
  // (Facebook connected, ads not). It still needs its own Connect.
  return { kind: "connect" };
}

/** The count on a group's heading: "3 connected", "1 account", "2 available". */
export function groupCount(key: string, rows: Array<Pick<RowInput, "connected">>): string {
  if (key === "none") return `${rows.length} available`;
  if (key === "fix") return `${rows.length} ${rows.length === 1 ? "account" : "accounts"}`;
  const connected = rows.filter((r) => r.connected).length;
  return `${connected} connected`;
}
