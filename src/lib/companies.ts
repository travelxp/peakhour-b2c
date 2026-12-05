import type { EngagerScore, EngagersResponse } from "@/lib/api/linkedin-content";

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

/** The lead company (from `GET /v1/leads/companies`) a company Page already is, matched on the api's own `key`; null when it is not a lead yet. */
export function leadOfCompany<T extends { key: string }>(row: Pick<CompanyRow, "name">, groups: readonly T[] | undefined): T | null {
  const k = companyNameKey(row.name);
  if (!k) return null;
  return groups?.find((g) => g.key === k) ?? null;
}
