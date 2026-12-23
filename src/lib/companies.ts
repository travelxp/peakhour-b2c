import type { CompanyCitiesResponse, EngagerScore, EngagersResponse } from "@/lib/api/linkedin-content";

/**
 * Leads › Companies paying attention (read only). The api ranks LinkedIn engagers by actor (`GET /v1/linkedin/content/engagers`); an
 * engager that is a company Page (`actorType: "org"`) is a company by definition, so those are the radar's rows. A PERSON's employer is
 * not in that read (their headline is free text), so people are never grouped into companies by guessing: that part needs an endpoint
 * that resolves each person's current company (api gap).
 */
export interface CompanyRow {
  id: string;
  name: string;
  /** Comments, reactions, reposts and mentions in the window. Reposts and mentions are absent on the 48-hour view, which never counts them. */
  engagements: number;
  comments: number;
  reactions: number;
  reposts: number | null;
  mentions: number | null;
  headline: string | null;
  lastCommentedAt: string | null;
  /** Their latest comment, while LinkedIn's 48-hour rule lets it be shown; empty after. */
  lastComment: string | null;
}

export function companiesFromEngagers(data: EngagersResponse | undefined): CompanyRow[] {
  return (data?.engagers ?? [])
    .filter((e): e is EngagerScore => e.actorType === "org")
    .map((e) => {
      const s = e.signals;
      return {
        id: e.actorUrn,
        name: e.actorProfile?.displayName?.trim() || "A company Page",
        engagements: s.commentCount + s.totalReactions + (s.repostCount ?? 0) + (s.mentionCount ?? 0),
        comments: s.commentCount,
        reactions: s.totalReactions,
        reposts: s.repostCount ?? null,
        mentions: s.mentionCount ?? null,
        headline: e.actorProfile?.headline ?? null,
        lastCommentedAt: s.lastCommentedAt || null,
        lastComment: s.lastCommentText?.trim() || null,
      };
    })
    .sort((a, b) => b.engagements - a.engagements || a.name.localeCompare(b.name));
}

/** How many of the ranked engagers are people (whose company is not read), for the "where this comes from" line. */
export function peopleNotGrouped(data: EngagersResponse | undefined): number {
  return (data?.engagers ?? []).filter((e) => e.actorType !== "org").length;
}

/** Engagements (comments, reactions, shares, mentions) by people whose company is not read: the "aren't counted" line says how many, not how many people. */
export function peopleEngagements(data: EngagersResponse | undefined): number {
  return (data?.engagers ?? [])
    .filter((e) => e.actorType !== "org")
    .reduce((t, e) => t + e.signals.commentCount + e.signals.totalReactions + (e.signals.repostCount ?? 0) + (e.signals.mentionCount ?? 0), 0);
}

export function kindsLine(r: Pick<CompanyRow, "comments" | "reactions" | "reposts" | "mentions">): string {
  const part = (n: number | null, one: string, many: string) => (n === null || n === 0 ? null : `${n} ${n === 1 ? one : many}`);
  return [part(r.reactions, "reaction", "reactions"), part(r.comments, "comment", "comments"), part(r.reposts, "share", "shares"), part(r.mentions, "mention", "mentions")].filter(Boolean).join(" · ") || "No engagement counted";
}

/**
 * The api's `companyKey` (`services/leads/lead-core.ts`), kept in step: "&" is "and", punctuation and a trailing legal suffix are dropped, so "Hive & Desk Pvt Ltd"
 * and "hive and desk" are one company. It is the grouping key a company with no website gets from the api (`GET /v1/leads/companies` `key`).
 */
export const companyNameKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(pvt|private|ltd|limited|llc|llp|inc|incorporated|corp|corporation|co|company|gmbh|plc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A website host, lowercased and without "www.", for comparing a row's domain with a group's. */
const hostKey = (d: string | null | undefined): string => (d ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");

/**
 * The lead company (from `GET /v1/leads/companies`) a company Page already is; null when it is not a lead yet.
 * ★The api's `key` is the company's DOMAIN when the group has one, and the name key only when it has none, so a name-key match alone misses every company that has a website
 * (re-audit fd6). A group is this company when its key is the row's name key, or its name has the same name key, or (when the row has a website) its domain or key is that website.
 */
export function leadOfCompany<T extends { key: string; name?: string; domain?: string | null }>(row: Pick<CompanyRow, "name"> & { domain?: string | null }, groups: readonly T[] | undefined): T | null {
  const k = companyNameKey(row.name);
  const d = hostKey(row.domain);
  if (!k && !d) return null;
  return (
    groups?.find((g) => {
      if (k && g.key === k) return true;
      if (k && g.name && companyNameKey(g.name) === k) return true;
      if (d && (hostKey(g.domain) === d || hostKey(g.key) === d)) return true;
      return false;
    }) ?? null
  );
}

/** A day on the business's clock, as "21 Nov". Empty for a missing or unreadable time, or when no zone is known (a day is never worked out from the browser's clock). */
export function postDay(iso: string | null | undefined, zone: string | null | undefined): string {
  if (!iso || !zone) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short" }).format(d);
}

/** "6 engagements, 2 comments": the per-post counts of one company (comments only when there are some, as drawn). */
export function postCountsLine(p: { engagements: number; comments: number }): string {
  const n = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`;
  return [n(p.engagements, "engagement", "engagements"), p.comments > 0 ? n(p.comments, "comment", "comments") : null].filter(Boolean).join(", ");
}

/** What is known of a company's city: a city, "none" (LinkedIn answered, the Page lists none), or "unread" (could not be read; never shown as "no city"). */
export type CityOf = { state: "city"; city: string } | { state: "none" } | { state: "unread" };

/** The city of one company, from the one cities read. While that read is pending or failed, every company is "unread". */
export function cityOf(urn: string, data: CompanyCitiesResponse | undefined): CityOf {
  const c = data?.cities.find((x) => x.actorUrn === urn);
  if (!c || c.state === "unread") return { state: "unread" };
  return c.city ? { state: "city", city: c.city } : { state: "none" };
}

/** One chip per city among the listed companies, biggest first then A to Z. Companies with no readable city add no chip. */
export function cityChips(rows: readonly CompanyRow[], data: CompanyCitiesResponse | undefined): Array<{ key: string; city: string; count: number }> {
  const n = new Map<string, { city: string; count: number }>();
  for (const r of rows) {
    const c = cityOf(r.id, data);
    if (c.state !== "city") continue;
    const key = cityKey(c.city);
    const have = n.get(key);
    n.set(key, { city: have?.city ?? c.city, count: (have?.count ?? 0) + 1 });
  }
  return [...n.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
}

/** "Kochi" and "kochi " are one city. */
export const cityKey = (city: string): string => city.trim().toLowerCase();

/** "11 engagements" / "1 engagement". */
export const engagementsLine = (n: number): string => `${n} ${n === 1 ? "engagement" : "engagements"}`;
