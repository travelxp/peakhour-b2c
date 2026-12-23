"use client";

import { useQuery } from "@tanstack/react-query";
import { googleAdsApi } from "@/lib/api/google-ads";
import { linkedInAdsApi } from "@/lib/api/linkedin-ads";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { xAdsApi, microsToDollars } from "@/lib/api/x-ads";
import { tiktokAdsApi } from "@/lib/api/tiktok-ads";
import { minorToMajor } from "@/lib/money";
import { readTargeting } from "@/lib/meta-ads-form";
import { LINKEDIN_BID_MODES, type CampaignCurrent } from "@/lib/campaign-edit";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

/** One ad set of an Instagram and Facebook campaign, as the page reads it: its own status, budget (major units), schedule and audience. */
export interface MetaAdSetRow {
  id: string;
  name: string;
  /** Meta's own status word, lower case: active, paused, ... */
  status: string;
  dailyBudget?: number;
  lifetimeBudget?: number;
  startDate?: string;
  endDate?: string | null;
  countries?: string[];
  ageMin?: number;
  ageMax?: number;
  /** The ad set targets cities, regions and the like, which this page cannot show or edit. */
  finerGeo: boolean;
  /** Made outside Peakhour: the api refuses every change, so no control is offered. */
  outside: boolean;
}

export interface CampaignDetail {
  channel: SettingsChannelKey;
  /** The id the channel's own routes take. */
  id: string;
  /** Ad account (Meta, X). */
  account?: string;
  adSetId?: string;
  /** Google: the ad account the campaign is in (its own routes take it for account-level reads). */
  adAccountId?: string;
  name: string;
  /** Lower-case status word the channel reports: active, paused, ... */
  status: string;
  objective?: string;
  /** X: made outside Peakhour (Peakhour has no record of it): read-only, and the api refuses a pause on it. */
  outside?: true;
  /** Google: a campaign with no ad account on file. Google cannot be asked for its settings, ads or targeting, so the page offers Pause only. */
  pauseOnly?: true;
  /** Google: Google never confirmed the campaign, so there is nothing to pause. */
  notCreated?: true;
  /** X: the ad account's name, when the campaign page names it. */
  accountName?: string;
  /** X: the payment method that bills the campaign, in words (its description and currency). */
  funding?: string;
  /** The channel's own currency, or undefined when it did not report one (amounts then show without a symbol). */
  currency?: string;
  current: CampaignCurrent;
  /** When the channel says the campaign last changed (Meta's updated_time), so the header shows a logged day only when no later change is possible. Channels that report none leave it out. */
  modifiedAt?: string;
  spent?: number;
  /** LinkedIn's spend has never been read (its performance never synced): the page says so, never "₹0 spent". */
  spendUnread?: boolean;
  /** Instagram and Facebook: every ad set of the campaign. Its ads are read by the Ads tab, per ad set, when opened. */
  adSets?: MetaAdSetRow[];
  /** Instagram and Facebook: the campaign has no budget of its own; its ad sets do, and a budget change is made on the ad set. */
  budgetOnAdSets?: true;
  /** The campaign has more ad sets than this page lists. */
  adSetsMore?: boolean;
  /** The ad account's time zone (Meta reads dates in it). */
  timezone?: string;
  ads: Array<{ id: string; name: string; /** The channel gave this ad no name (`name` is a stand-in): never shown as the ad's name. */ unnamed?: true; status: string; effectiveStatus?: string; outside?: true; reviewFeedback?: string[]; /** The channel reported no status for this ad (never the campaign's own status in its place). */ statusUnknown?: true }>;
  /** False when this page did not ask the channel for its ads: an empty list then means "not listed here", never "no ads". */
  adsListed?: boolean;
  /** The channel has more ads than this page lists (TikTok lists the first 100). */
  adsMore?: boolean;
  /** Figures the channel reported for the campaign: absent means not reported, never zero. */
  stats?: { impressions?: number; clicks?: number; spend?: number };
}

export type CampaignDetailState =
  | { kind: "loading" }
  | { kind: "error"; reason?: string; refetch: () => void }
  | { kind: "missing" }
  | { kind: "ready"; detail: CampaignDetail; refetch: () => void };

/**
 * A time as Meta sends it ("2026-12-03T10:00:00+0000": the offset has no colon, which Safari's Date refuses) as a full ISO time, or undefined when it is not a time. The header compares it as a moment.
 */
export function metaTimeIso(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const fixed = raw.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  // Only the form every browser parses (an offset with a colon, or Z): Node accepts more than Safari does, so the check is on the text, not on what Date tolerates here.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(fixed)) return undefined;
  const t = new Date(fixed).getTime();
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : undefined);

const positive = (v: string | undefined) => (typeof v === "string" && /^\d+$/.test(v) && Number(v) > 0 ? v : undefined);
export const metaAdRows = (ads: Awaited<ReturnType<typeof metaAdsApi.listAds>>["ads"]): CampaignDetail["ads"] =>
  ads.map((a) => ({ id: a.id, name: a.name?.trim() ? a.name : "Ad", ...(a.name?.trim() ? {} : { unnamed: true as const }), status: a.status.toLowerCase(), ...(a.effectiveStatus ? { effectiveStatus: a.effectiveStatus } : {}), ...(a.reviewFeedback?.length ? { reviewFeedback: a.reviewFeedback } : {}), ...(a.onRecord === false ? { outside: true as const } : {}) }));

/** The earliest start among the ad sets (the campaign's own start when Meta sends none): the page never takes the first ad set's start for the campaign's. */
function earliestStart(sets: Array<{ startTime?: string }>): string | undefined {
  const at = sets.map((s) => ({ raw: s.startTime, ms: Date.parse(metaTimeIso(s.startTime) ?? "") })).filter((t): t is { raw: string; ms: number } => Boolean(t.raw) && !Number.isNaN(t.ms)).sort((a, b) => a.ms - b.ms);
  return at[0]?.raw;
}

/** The campaign's end when it has none of its own: the latest ad set end, but only when EVERY ad set ends (one with no end runs on, so the campaign has none). */
function latestEnd(sets: Array<{ endTime?: string }>): string | undefined {
  if (sets.length === 0 || sets.some((s) => !s.endTime)) return undefined;
  const at = sets.map((s) => ({ raw: s.endTime as string, ms: Date.parse(metaTimeIso(s.endTime) ?? "") })).filter((t) => !Number.isNaN(t.ms)).sort((a, b) => b.ms - a.ms);
  return at[0]?.raw;
}

export async function loadMeta(id: string, account: string | undefined): Promise<CampaignDetail | null> {
  const accounts = await metaAdsApi.listAdAccounts();
  const acct = account ?? accounts.defaultId ?? accounts.enabledIds[0] ?? accounts.accounts[0]?.id;
  if (!acct) return null;
  const adAccount = accounts.accounts.find((a) => a.id === acct);
  const currency = adAccount?.currency;
  const { campaigns } = await metaAdsApi.listCampaigns(acct);
  const c = campaigns.find((x) => x.id === id);
  if (!c) return null;
  const { adSets, truncated: adSetsTruncated } = await metaAdsApi.listAdSets(acct, id);
  const adSet = adSets[0];
  // ★No ads are read here: each ad set reads its own when the Ads tab opens it (a Graph call each), so landing on the page costs the campaign list and the ad set list only.
  const geo = (adSet?.targeting?.geo_locations as { countries?: string[] } | undefined)?.countries;
  const major = (v?: string) => (v ? minorToMajor(Number(v), currency ?? "") : undefined);
  const budgetOnAdSets = !positive(c.dailyBudget) && !positive(c.lifetimeBudget) && adSets.some((s) => positive(s.dailyBudget) || positive(s.lifetimeBudget));
  // A campaign with no budget of its own reports none: the first ad set's budget is never shown as the campaign's.
  const daily = major(c.dailyBudget) ?? (budgetOnAdSets ? undefined : major(adSet?.dailyBudget));
  const lifetime = major(c.lifetimeBudget) ?? (budgetOnAdSets ? undefined : major(adSet?.lifetimeBudget));
  const adSetRows: MetaAdSetRow[] = adSets.map((s) => {
    const t = readTargeting(s.targeting);
    const sMajor = (v?: string) => { const p = positive(v); return p ? minorToMajor(Number(p), currency ?? "") : undefined; };
    return {
      id: s.id, name: s.name, status: s.status.toLowerCase(), dailyBudget: sMajor(s.dailyBudget), lifetimeBudget: sMajor(s.lifetimeBudget),
      startDate: day(s.startTime), endDate: day(s.endTime) ?? null,
      countries: t.countries.length ? t.countries : undefined, ageMin: t.ageMin ? Number(t.ageMin) : undefined, ageMax: t.ageMax ? Number(t.ageMax) : undefined,
      finerGeo: t.finerGeo, outside: s.onRecord === false,
    };
  });
  return {
    channel: "meta", id, account: acct, adSetId: adSet?.id, adSets: adSetRows, ...(budgetOnAdSets ? { budgetOnAdSets: true as const } : {}), ...(adSetsTruncated ? { adSetsMore: true } : {}), ...(adAccount?.timezone ? { timezone: adAccount.timezone } : {}), name: c.name, status: c.status.toLowerCase(), objective: c.objective, currency, ...(metaTimeIso(c.updatedTime) ? { modifiedAt: metaTimeIso(c.updatedTime) } : {}),
    current: {
      name: c.name, dailyBudget: daily, lifetimeBudget: lifetime, // ★A TRUNCATED AD SET LIST IS NOT ALL OF THEM (CAMPDET round 13): the earliest start and the latest end of some ad sets are not the campaign's, so with more ad sets than were read only the campaign's own start and stop are used.
      startDate: day(c.startTime || (adSetsTruncated ? undefined : earliestStart(adSets))), endDate: day(c.stopTime || (adSetsTruncated ? undefined : latestEnd(adSets))) ?? null,
      countries: geo, ageMin: adSet?.targeting?.age_min as number | undefined, ageMax: adSet?.targeting?.age_max as number | undefined,
    },
    ads: [],
  };
}

export async function loadGoogle(id: string): Promise<CampaignDetail | null> {
  const { campaigns } = await googleAdsApi.listCampaigns();
  const c = campaigns.find((x) => x.id === id);
  if (!c) return null;
  // ★NO AD ACCOUNT ON FILE: every account-level read (settings, ads, bidding) is refused for such a row, but a pause never is, so the page still opens, with Pause only.
  if (!c.adAccountId) {
    // A row Google never confirmed has nothing in Google to pause: the page says so and offers no Pause.
    if (!c.platformCampaignId) return { channel: "google", id, name: c.name, status: c.status.toLowerCase(), currency: c.currency, current: { name: c.name }, ads: [], pauseOnly: true, notCreated: true };
    return { channel: "google", id, name: c.name, status: c.status.toLowerCase(), currency: c.currency, current: { name: c.name }, spent: c.budget?.spent, ads: [], pauseOnly: true };
  }
  // Bidding is read beside the settings: its current value is what an undo puts back. An unreadable one is left out, never guessed.
  const [s, groups, bidding] = await Promise.all([googleAdsApi.getSettings(id), googleAdsApi.getAdGroups(id).catch(() => null), googleAdsApi.getBidding(id).catch(() => null)]);
  const b = bidding?.bidding;
  const net = s.settings.network;
  return {
    channel: "google", id, ...(c.adAccountId ? { adAccountId: c.adAccountId } : {}), name: s.settings.name, status: c.status.toLowerCase(), objective: s.settings.channelType, currency: s.settings.budget.currencyCode,
    current: {
      name: s.settings.name, dailyBudget: s.settings.budget.amount, startDate: s.settings.startDate, endDate: s.settings.endDate,
      ...(net ? { network: ["search", ...(net.searchPartners ? ["search_partners"] : []), ...(net.displayNetwork ? ["display"] : [])] } : {}),
      ...(b?.managed && (b.strategy === "MAXIMIZE_CONVERSIONS" || b.strategy === "TARGET_CPA" || b.strategy === "TARGET_ROAS") ? { bidding: { strategy: b.strategy, form: b.form, ...(b.target !== undefined ? { target: b.target } : {}) } } : {}),
    },
    spent: c.budget?.spent,
    ads: (groups?.ads ?? []).map((a) => {
      // The first headline is the ad's name; an ad with none is "Ad" for the list and never named that in the Changes tab.
      const headline = a.headlines[0]?.trim();
      return { id: a.id, name: headline || "Ad", ...(headline ? {} : { unnamed: true as const }), status: a.status.toLowerCase() };
    }),
  };
}

export async function loadLinkedIn(id: string): Promise<CampaignDetail | null> {
  const { campaigns } = await linkedInAdsApi.managedCampaigns();
  const c = campaigns.find((x) => x._id === id);
  if (!c) return null;
  const bidMode = LINKEDIN_BID_MODES.find((m) => m.value === c.linkedinBuild?.bidding)?.value;
  return {
    channel: "linkedin", id, name: c.name, status: String(c.status).toLowerCase(), objective: c.objective, currency: c.currency,
    current: {
      name: c.name, dailyBudget: c.budget?.daily, lifetimeBudget: c.budget?.total, endDate: day(c.schedule?.endsAt) ?? null, startDate: day(c.schedule?.activatedAt ?? c.schedule?.launchedAt),
      // The bidding Peakhour built the campaign with; a campaign it did not build reports none, and the page says so.
      ...(bidMode ? { bidding: { mode: bidMode, ...(c.linkedinBuild?.bidAmount !== undefined ? { amount: c.linkedinBuild.bidAmount } : {}) } } : {}),
    },
    // LinkedIn's list of ads is the creative ids the campaign holds; it reports no status of each one, and the campaign's own status is not an ad's.
    // The spend the api judged on (`performance.spend`); `budget.spent` is not reliably maintained for LinkedIn.
    // ★NEVER SYNCED IS NOT ZERO (2026-12-22, owner decision, review round 13): with no performance, or none with a `lastUpdated`, nothing was read, so no figure is shown and the page says "spend not read yet".
    // Synced and reporting a figure: that figure. Synced with none (spend undefined), or never synced: not read, never the budget's `spent` and never zero.
    ...(c.performance?.lastUpdated && c.performance.spend !== undefined ? { spent: c.performance.spend } : { spendUnread: true as const }), ads: (c.linkedCreativeUrns ?? []).map((u) => ({ id: u, name: "Ad", unnamed: true as const, status: "unknown", statusUnknown: true as const })),
  };
}

export async function loadX(id: string, account: string | undefined): Promise<CampaignDetail | null> {
  const accounts = await xAdsApi.listAccounts();
  // The business's default ad account first (it is where its campaigns are made), then its other enabled ones; an account named in the address is the only one asked.
  const order = account ? [account] : [...new Set([accounts.defaultId, ...(accounts.enabledIds ?? []), accounts.accounts[0]?.id].filter((x): x is string => !!x))];
  for (const acct of order) {
    const campaigns = await xAdsApi.listCampaigns(acct);
    const c = campaigns.find((x) => x.id === id);
    if (!c) continue;
    // The campaign's own funding instrument names its currency; the account's first one is not the campaign's.
    const funding = await xAdsApi.listFundingInstruments(acct).catch(() => []);
    const instrument = funding.find((f) => f.id === c.fundingInstrumentId) ?? (funding.length === 1 ? funding[0] : undefined);
    const currency = instrument?.currency;
    // Its ads: the promoted posts of each of its ad groups. A read that fails is "not listed", never "no ads".
    const ads = await loadXAds(acct, id);
    return {
      channel: "x", id, account: acct, name: c.name, status: c.status.toLowerCase(), currency, ...(c.onRecord === false ? { outside: true as const } : {}), ...(instrument ? { funding: `${instrument.description || "Payment method"}${currency ? ` (${currency})` : ""}` } : {}),
      current: { name: c.name, dailyBudget: microsToDollars(c.dailyBudgetAmountLocalMicro), lifetimeBudget: c.totalBudgetAmountLocalMicro ? microsToDollars(c.totalBudgetAmountLocalMicro) : undefined, startDate: day(c.startTime), endDate: day(c.endTime) ?? null },
      ads: ads ?? [], adsListed: ads !== null,
    };
  }
  return null;
}

export async function loadXAds(account: string, campaignId: string): Promise<CampaignDetail["ads"] | null> {
  try {
    const lineItems = await xAdsApi.listLineItems(account, campaignId);
    const lists = await Promise.all(lineItems.map((li) => xAdsApi.listPromotedTweets(account, li.id)));
    return lists.flat().map((t) => ({ id: t.id, name: `Post ${t.tweetId}`, status: t.status.toLowerCase(), ...(t.approvalStatus ? { effectiveStatus: t.approvalStatus } : {}) }));
  } catch {
    return null;
  }
}

/** TikTok's ads as the page holds them: an ad TikTok gave no name (`named` false, `name` the "Ad" stand-in) is `unnamed`, so the Changes tab never shows "Ad: Ad". */
export const tiktokAdRows = (listed: Array<{ id: string; name: string; named?: boolean; status?: string }>): CampaignDetail["ads"] =>
  listed.map((a) => {
    const base = { id: a.id, name: a.name, ...(a.named === false ? { unnamed: true as const } : {}) };
    return a.status ? { ...base, status: a.status === "enable" ? "active" : a.status === "disable" ? "paused" : a.status } : { ...base, status: "unknown", statusUnknown: true as const };
  });

export async function loadTikTok(id: string): Promise<CampaignDetail | null> {
  const c = await tiktokAdsApi.getCampaign(id);
  // TikTok lists its ads through the api; a failed read says "not listed here", never "no ads".
  const listedRes = await tiktokAdsApi.listAds(id).catch(() => null);
  const listed = listedRes ? listedRes.ads : null;
  return {
    channel: "tiktok", id, account: c.adAccountId, name: c.name, status: c.status.toLowerCase(), objective: c.objective?.replace(/_/g, " "), currency: c.currency,
    // The campaign's lifetime figure is shown only when the campaign has one; a daily-only campaign edits its daily budget.
    current: { name: c.name, dailyBudget: c.budget.daily, lifetimeBudget: c.budget.total, startDate: day(c.schedule.startsAt), endDate: day(c.schedule.endsAt) ?? null },
    spent: c.budget.spent,
    ads: tiktokAdRows(listed ?? []),
    adsListed: listed !== null,
    adsMore: listedRes?.more === true ? true : undefined,
    stats: c.stats,
  };
}

/** One campaign on its own channel, read live through that channel's routes. A failed read is an error with Try again, never "not found". */
export function useCampaignDetail(channel: SettingsChannelKey | null, id: string, account?: string): CampaignDetailState {
  const q = useQuery({
    queryKey: ["growth-campaign-detail", channel, id, account ?? null],
    enabled: channel !== null,
    retry: false,
    staleTime: 30_000,
    queryFn: () => (channel === "meta" ? loadMeta(id, account) : channel === "google" ? loadGoogle(id) : channel === "linkedin" ? loadLinkedIn(id) : channel === "tiktok" ? loadTikTok(id) : loadX(id, account)),
  });
  if (channel === null) return { kind: "missing" };
  if (q.isError) return { kind: "error", reason: q.error instanceof Error ? q.error.message : undefined, refetch: () => void q.refetch() };
  if (q.isPending) return { kind: "loading" };
  if (!q.data) return { kind: "missing" };
  return { kind: "ready", detail: q.data, refetch: () => void q.refetch() };
}
