/**
 * The pure decisions behind the merchant Home page (/dashboard/overview):
 * which accounts count as connected, the Needs you order, the money line, and
 * the five-step setup card. Kept out of the page so each can be tested without
 * rendering anything.
 */
import { isRecoverableStatus } from "@/lib/integration-card-state";
import { metaRefusal, type MetaPublishAnswer } from "@/lib/channel-connection";
import { capabilitySwitchedOff, flattenMetaIntegration, META_VIRTUAL_CARDS, isMetaVirtual, type MetaLoginInfo } from "@/lib/integrations-meta";
import { minorToMajor } from "@/lib/money";
import { waitingFor, type NeedsYouGroup, type NeedsYouItem, type Pillar } from "@/hooks/use-needs-you";
import type { NeedsYouRow } from "@/components/console/needs-you-list";

// ── Connected accounts ─────────────────────────────────────

/** The slice of a GET /v1/integrations row Home reads. */
export interface HomeIntegrationRow extends MetaLoginInfo {
  provider: string;
  name?: string;
  connected?: boolean;
  status?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  account?: { name?: string; extra?: Record<string, any> };
}

export interface ConnectedAccount {
  provider: string;
  name: string;
  /** The account's own name (a store, a page), when the api knows it. */
  accountName?: string;
  state: "live" | "needs_reconnect";
}

/**
 * A Meta card a broken connection never had (no Page, no ad account, or the
 * capability switched off). Flatten copies the parent's status onto all four
 * cards, so without this a Pages-only connection that needs reconnecting
 * would list Meta Ads and WhatsApp as broken too.
 */
function metaCardNeverHeld(r: HomeIntegrationRow): boolean {
  if (!isMetaVirtual(r.provider)) return false;
  const card = META_VIRTUAL_CARDS.find((c) => c.virtualProvider === r.provider);
  const extra = r.account?.extra ?? {};
  return !card || !card.hasResources(extra) || capabilitySwitchedOff(card, extra);
}

/**
 * Accounts to list on Home: every integration the business holds a
 * connection for. A broken connection is listed too, flagged, because
 * hiding it would hide the one thing the merchant has to act on. Providers
 * the merchant never connected are not listed; the page shows one
 * "Connect more" link instead.
 *
 * Meta is one `facebook` connection that carries Pages, Instagram, Meta Ads
 * and WhatsApp. It is expanded into those four rows by the same helper the
 * Connected accounts page uses (`flattenMetaIntegration`), so Home lists
 * exactly the Meta accounts that page shows as connected, and flags the one
 * whose own login is broken.
 */
export function connectedAccounts(rows: readonly HomeIntegrationRow[] | undefined, metaPublish?: MetaPublishAnswer): ConnectedAccount[] {
  const out: ConnectedAccount[] = [];
  const flat = flattenMetaIntegration<HomeIntegrationRow>([...(rows ?? [])], (item, card) => ({
    name: card.name,
    account: { ...item.account, name: card.getResourceSummary(item.account?.extra || {}) || item.account?.name },
  }));
  for (const r of flat) {
    // ONE RULE (A3-3): Facebook Pages and Instagram are live only when a post can really be sent (the api's `metaPublish` answer, `channel-connection.ts`): a Pages login with no Page
    // chosen is not "live" here while Create says "Choose a Page". A login the api calls broken is listed as needing a reconnect.
    const key = r.provider === "facebook_pages" ? "facebook" : r.provider === "instagram" ? "instagram" : null;
    const refusal = r.connected === true && key ? metaRefusal(metaPublish?.[key]) : null;
    if (refusal !== null && refusal !== "needs_reconnect") continue;
    const live = r.connected === true && refusal === null;
    const broken = !live && (refusal === "needs_reconnect" || (isRecoverableStatus(r.status) && !metaCardNeverHeld(r)));
    if (!live && !broken) continue;
    out.push({
      provider: r.provider,
      name: r.name || r.provider,
      accountName: r.account?.name || undefined,
      state: live ? "live" : "needs_reconnect",
    });
  }
  // Broken first (it needs the merchant), then alphabetical for a stable list.
  return out.sort(
    (a, b) =>
      Number(b.state === "needs_reconnect") - Number(a.state === "needs_reconnect") ||
      a.name.localeCompare(b.name),
  );
}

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
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: major % 1 === 0 ? 0 : 2 }).format(major);
  } catch {
    return `${major.toLocaleString(locale)} ${currency}`;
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
