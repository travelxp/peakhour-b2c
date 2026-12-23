/**
 * The pure decisions behind the merchant Home page (/dashboard/overview):
 * the Needs you order, the money line, and
 * the five-step setup card. Kept out of the page so each can be tested without
 * rendering anything.
 */
import { minorToMajor } from "@/lib/money";
import { waitingFor, type NeedsYouGroup, type NeedsYouItem, type Pillar } from "@/hooks/use-needs-you";
import type { NeedsYouRow } from "@/components/console/needs-you-list";
import { fmtNum, numberLocale } from "@/lib/number-format";

// ── Needs you, grouped by pillar ───────────────────────────

/** The order Home lists pillars in: decisions that move money first, accounts last (as the prototype does). */
export const HOME_PILLAR_ORDER: readonly Pillar[] = ["growth", "content", "commerce", "website", "studio", "presence", "inbox", "leads", "account"];

/** Every row from `useNeedsYou().byPillar`, in Home's pillar order, each keeping its own order inside its pillar. */
export function homeNeedsRows(byPillar: Record<Pillar, NeedsYouItem[]>): NeedsYouItem[] {
  return HOME_PILLAR_ORDER.flatMap((p) => byPillar[p] ?? []);
}

/**
 * Home's Needs you rows: ONE per pillar (the api's `groups`): the pill "Content · 3", up to three titles, "and N more", one verb. An older api sends no
 * groups; then every deduped row is listed, as before. Maps only: the api groups, dedupes and counts.
 */
export function homeNeedsGroupRows(groups: NeedsYouGroup[] | null, byPillar: Record<Pillar, NeedsYouItem[]>, now: Date = new Date()): NeedsYouRow[] {
  if (!groups) return homeNeedsRows(byPillar);
  return groups.map((g) => {
    const age = waitingFor(g.since, now);
    const meta = [g.more > 0 ? `and ${g.more} more` : "", age].filter(Boolean).join(" · ");
    return { id: `group:${g.pillar}`, title: g.titles.join(", "), ...(meta ? { meta } : {}), verb: g.verb, href: g.href, pillar: g.pillar, pillarCount: g.count, ...(g.atLeast ? { pillarCountAtLeast: true } : {}) };
  });
}

/** "17 decisions across 7 pillars", or "?" when the count cannot be read. Queues are named as uncounted. */
export function needsYouSummary(total: number | null, byPillar: Record<Pillar, NeedsYouItem[]>): string {
  if (total === null) return "? waiting · queues like Inbox and Comments keep their own counts";
  const pillars = HOME_PILLAR_ORDER.filter((p) => (byPillar[p]?.length ?? 0) > 0).length;
  const what = total === 1 ? "1 decision" : `${total} decisions`;
  const across = pillars > 1 ? ` across ${pillars} pillars` : "";
  return `${what}${across} · queues like Inbox and Comments keep their own counts`;
}

// ── Sales line ─────────────────────────────────────────────

/** A money amount from minor units in the store currency, in the member's number format. Never a hardcoded symbol. */
export function formatStoreMoney(minor: number, currency: string, locale?: string): string {
  const major = minorToMajor(minor, currency);
  const loc = locale ?? numberLocale(currency);
  try {
    return fmtNum(major, { style: "currency", currency, maximumFractionDigits: major % 1 === 0 ? 0 : 2 }, loc);
  } catch {
    // an unknown currency code: the bare number in the SAME locale, then the code (review round 2: the fallback honours `locale` too)
    return `${fmtNum(major, undefined, loc)} ${currency}`;
  }
}

// ── Setup card: five steps ─────────────────────────────────

export interface HomeSetupStep {
  key: "store" | "accounts" | "leadform" | "limits" | "team";
  label: string;
  detail: string;
  /** `true` done, `false` not done, `null` no source says (shown as a to-do, never counted done). */
  done: boolean | null;
  href: string;
  /** Button words for a step that is not done. */
  action: string;
}

/**
 * The one setup card (design: "2 of 5 done"). Each step's state comes from a real read; a step nothing can read stays `null` and is shown as to-do.
 * The lead-form step is done once a TEST lead has reached the inbox (`GET /v1/home/setup-checks`, `testLeadDelivered`); while that read is
 * pending or failed it stays `null`, shown as to-do and never counted done.
 */
export function setupSteps(input: {
  hasStore: boolean | null;
  hasAccounts: boolean | null;
  /** A test lead has been delivered; `null` while that read is pending or failed. */
  hasLeadTest: boolean | null;
  hasLimits: boolean | null;
  hasTeam: boolean | null;
}): HomeSetupStep[] {
  return [
    { key: "store", label: "Connect your store", detail: "So Peakhour can see your products and orders.", done: input.hasStore, href: "/dashboard/integrations", action: "Connect store" },
    { key: "accounts", label: "Connect your social and ad accounts", detail: "One is enough to start. Each one lets Peakhour post, reply and measure.", done: input.hasAccounts, href: "/dashboard/integrations", action: "Connect accounts" },
    { key: "leadform", label: "Check your lead form works", detail: "A test lead shows whether forms reach you.", done: input.hasLeadTest, href: "/dashboard/leads", action: "Open Leads" },
    { key: "limits", label: "Set limits for each agent", detail: "Budgets and the Emergency stop live in one place.", done: input.hasLimits, href: "/dashboard/settings/autonomy", action: "Open Autonomy" },
    { key: "team", label: "Give your team their areas", detail: "Who is told about what, by area.", done: input.hasTeam, href: "/dashboard/settings/team", action: "Open Team" },
  ];
}

/** How many steps are known to be done. */
export function setupDoneCount(steps: readonly HomeSetupStep[]): number {
  return steps.filter((s) => s.done === true).length;
}

/** True while at least one step is not known to be done. */
export function setupOutstanding(steps: readonly HomeSetupStep[]): boolean {
  return steps.some((s) => s.done !== true);
}

/**
 * Whether Home's Setup card may show: the stats have answered and say onboarding is not finished. The card is the only reader of the store, accounts,
 * test-lead and team reads, so Home starts them only when this is true (a finished business never reads them, and never polls the full Home summary).
 */
export function setupCardMayShow(stats: { onboarding?: { completed?: boolean } } | undefined): boolean {
  return stats !== undefined && !stats.onboarding?.completed;
}
