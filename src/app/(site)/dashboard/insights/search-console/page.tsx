"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  ArrowRight,
  MousePointerClick,
  Eye,
  Trophy,
  Sparkles,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { TrendChart } from "@/components/viz/trend-chart-lazy";
import { ComparisonChart } from "@/components/viz/comparison-chart-lazy";
import { DeltaChip } from "@/components/viz/delta-chip";
import { periodDelta, type PeriodDelta } from "@/lib/period-delta";
import { splitPeriods } from "@/lib/period-series";
import { ExplainCard } from "@/components/dashboard/explain-card";
import { useSetAskEntityIds } from "@/providers/ask-context-provider";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { describeActionPage, stripUnsafeText } from "@/lib/search-action-page";
import { brandTileStyle } from "@/components/brand/brand-colors";

// ── Types (mirror peakhour-api search-insights service) ─────────────────────
interface ConnectionStatus {
  provider: string;
  status?: "active" | "disconnected" | "expired" | "error";
  connectedAt?: string;
  lastSyncAt?: string;
  lastError?: string;
  account?: { externalId: string; name: string; profileUrl?: string };
}

interface CapabilitiesResponse {
  provider: string;
  account?: { extra?: { sites?: Array<{ siteUrl: string; permissionLevel: string }> } };
  properties?: Array<{ siteUrl: string; channel?: string; isDefault?: boolean }>;
  siteUrl?: string | null;
}

type ActionType = "win_the_click" | "improve_ranking" | "create_content" | "double_down";

interface SearchAction {
  type: ActionType;
  query: string;
  clicks: number;
  impressions: number;
  ctrPct: number;
  position: number;
  impact: "high" | "medium" | "low";
  estMonthlyClicks: number;
  headline: string;
  detail: string;
  recommendation: string;
  /**
   * The page this action applies to.
   *
   * ★OPTIONAL, AND ABSENT IS ORDINARY. The api pairs only the top ~30 terms by
   * upside and refreshes them about daily, so a freshly connected property has
   * a full worklist and no addresses for up to a day, and the tail of a long
   * worklist legitimately has none. A card without one is the card we shipped
   * before this existed — never an error state.
   */
  url?: string;
}

type MovementKind = "new_winner" | "slipped" | "dropped" | "rising" | "falling";
interface Movement {
  kind: MovementKind;
  query: string;
  position: number;
  prevPosition?: number;
  impressions: number;
  detail: string;
}
interface SearchDigest {
  hasComparison: boolean;
  headline: string;
  trend: {
    clicks: { now: number; prev: number; deltaPct: number | null };
    impressions: { now: number; prev: number; deltaPct: number | null };
    avgPosition: { now: number; prev: number; delta: number | null };
  };
  movements: Movement[];
}

type HealthIssueKind = "not_indexed" | "blocked" | "canonical_mismatch" | "mobile" | "rich_results";
interface HealthIssue {
  kind: HealthIssueKind;
  url: string;
  title?: string;
  detail: string;
  recommendation: string;
}
interface HealthReport {
  checked: number;
  indexed: number;
  notIndexed: number;
  issues: HealthIssue[];
  summary: string;
}

interface GscTrendPoint {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface SearchInsightsResponse {
  connected: boolean;
  configured: boolean;
  pending: boolean;
  isPaid: boolean;
  siteUrl?: string;
  totals?: { clicks: number; impressions: number; avgPosition: number; queries: number };
  digest?: SearchDigest;
  health?: HealthReport;
  actions: SearchAction[];
  locked: number;
  /** Day-grain totals series for the trend chart (may be empty until the totals
   *  sync has written rows). */
  trend?: GscTrendPoint[];
  trendWindowDays?: number;
}

// ── Presentation helpers ────────────────────────────────────────────────────
const ACTION_LABEL: Record<ActionType, string> = {
  win_the_click: "Win the click",
  improve_ranking: "Improve ranking",
  create_content: "Create content",
  double_down: "Double down",
};

const IMPACT_STYLE: Record<SearchAction["impact"], string> = {
  high: "bg-success/15 text-success-on-tint",
  medium: "bg-warning/15 text-warning-on-tint",
  low: "bg-muted text-muted-foreground",
};

const MOVEMENT_STYLE: Record<MovementKind, { dot: string; label: string }> = {
  new_winner: { dot: "bg-success", label: "New winner" },
  rising: { dot: "bg-success", label: "Rising" },
  slipped: { dot: "bg-destructive", label: "Slipped" },
  dropped: { dot: "bg-destructive", label: "Dropped" },
  falling: { dot: "bg-warning", label: "Falling" },
};

const HEALTH_ISSUE_LABEL: Record<HealthIssueKind, string> = {
  not_indexed: "Not indexed",
  blocked: "Blocked",
  canonical_mismatch: "Canonical mismatch",
  mobile: "Mobile",
  rich_results: "Rich results",
};

function num(n: number): string {
  return n.toLocaleString();
}

export default function SearchConsoleInsightsPage() {
  const qc = useQueryClient();
  const [property, setProperty] = useState<string | undefined>(undefined);

  const statusQ = useQuery({
    queryKey: ["integration-status", "google_search_console"],
    queryFn: () => api.get<ConnectionStatus>("/v1/integrations/google_search_console/status"),
    refetchOnWindowFocus: false,
  });

  const capQ = useQuery({
    queryKey: ["integration-cap", "google_search_console"],
    queryFn: () =>
      api.get<CapabilitiesResponse>("/v1/integrations/google_search_console/capabilities"),
    // Include "error" — a last-sync failure doesn't invalidate the verified
    // properties / picker; gating them off would wrongly show "no properties".
    enabled: statusQ.data?.status === "active" || statusQ.data?.status === "error",
    refetchOnWindowFocus: false,
  });

  const insightsQ = useQuery({
    queryKey: ["search-insights", property ?? "default"],
    queryFn: () =>
      api.get<SearchInsightsResponse>(
        `/v1/content/search-insights${property ? `?siteUrl=${encodeURIComponent(property)}` : ""}`,
      ),
    enabled: statusQ.data?.status === "active" || statusQ.data?.status === "error",
    refetchOnWindowFocus: false,
  });

  const syncMut = useMutation({
    mutationFn: () => api.post("/v1/integrations/google_search_console/sync", {}),
    onSuccess: () => {
      toast.success("Sync started — insights will refresh shortly");
      qc.invalidateQueries({ queryKey: ["integration-status"] });
      qc.invalidateQueries({ queryKey: ["search-insights"] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Sync failed"),
  });

  // Connected with no site chosen: the verified sites are offered here, and the choice is the one the sync reads
  // (`config.properties[]`, with the first as the default so every surface resolves it).
  const chooseMut = useMutation({
    mutationFn: (siteUrl: string) => {
      // keep every property already chosen; the new one is added as the default (the api keeps exactly one default)
      const kept = properties
        .filter((p) => p.siteUrl && p.siteUrl !== siteUrl)
        .map((p) => ({ siteUrl: p.siteUrl, ...(p.channel ? { channel: p.channel } : {}), isDefault: false }));
      return api.put("/v1/integrations/google_search_console/gsc-properties", {
        properties: [{ siteUrl, isDefault: true }, ...kept],
      });
    },
    onSuccess: () => {
      toast.success("Site chosen. Insights will fill in after the next sync.");
      qc.invalidateQueries({ queryKey: ["integration-cap"] });
      qc.invalidateQueries({ queryKey: ["integration-status"] });
      qc.invalidateQueries({ queryKey: ["search-insights"] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not choose that site"),
  });

  // Publish the resolved GSC property so Ask Peakhour on this page pre-scopes its
  // tools to it (cleared on unmount). Called unconditionally before any early
  // return per the rules of hooks; falls back to the picked property before the
  // insights response resolves the default.
  useSetAskEntityIds({ siteUrl: insightsQ.data?.siteUrl ?? property });

  if (statusQ.isLoading) {
    return (
      <PageShell width="wide">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
      </PageShell>
    );
  }

  const status = statusQ.data;
  const sites = capQ.data?.account?.extra?.sites ?? [];
  const properties = capQ.data?.properties ?? [];
  // The picker offers only CONFIGURED properties (config.properties[]) — the ones
  // the sync actually pulls (selectedGscProperties). A verified-but-unconfigured
  // site would resolve on read but has zero synced rows and is NEVER added to the
  // sync set, so offering it here would strand the user on a permanent "gathering
  // data" state with no path forward. Adding a property happens on Integrations
  // (which the not_configured state already directs to).
  const selectableProperties = properties.map((p) => p.siteUrl).filter(Boolean);
  const isWorking = status?.status === "active" || status?.status === "error";
  const needsReconnect = status?.status === "expired";
  const data = insightsQ.data;
  const clicksCompare = splitPeriods(
    data?.trend as unknown as Array<{ date: string; [k: string]: string | number }> | undefined,
    "clicks",
    28,
  );

  return (
    <PageShell width="wide">

      <PageHeader
        icon={
          <div className="rounded-lg p-2" style={brandTileStyle("googleSearchConsole")}>
            <Search className="h-5 w-5 text-white" />
          </div>
        }
        title="Google search"
        description="What's happening in Google Search — and what to do about it."
        actions={
          isWorking && (
            <>
              {selectableProperties.length > 1 && (
                <Select
                  value={property ?? "__default__"}
                  onValueChange={(v) =>
                    setProperty(v === "__default__" ? undefined : v)
                  }
                >
                  <SelectTrigger className="w-55" aria-label="Property">
                    <SelectValue placeholder="Property" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__default__">Default property</SelectItem>
                    {selectableProperties.map((siteUrl) => (
                      <SelectItem key={siteUrl} value={siteUrl}>
                        {siteUrl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={syncMut.isPending}
                onClick={() => syncMut.mutate()}
              >
                <RefreshCw
                  className={`mr-2 h-4 w-4 ${syncMut.isPending ? "animate-spin" : ""}`}
                />
                Sync now
              </Button>
            </>
          )
        }
      />

      {!isWorking ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              {needsReconnect ? "Connection expired" : "Not connected"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {needsReconnect
                ? "Your Search Console connection expired. Reconnect to resume tracking what's happening in search."
                : "Connect Google Search Console to see which pages are winning, which are slipping, and exactly what to do next."}
            </p>
            <Button asChild>
              <Link href="/dashboard/integrations">
                {needsReconnect ? "Reconnect" : "Go to Connected accounts"}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {status?.lastError && (
            <div className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning-on-tint">
              <strong>Last sync note:</strong> {status.lastError}
            </div>
          )}

          {/* ── Empty states from the insights endpoint ── */}
          {insightsQ.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : insightsQ.isError ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4" />
                  Couldn&apos;t load your insights
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  We couldn&apos;t reach your Search Console insights just now. This is usually
                  temporary.
                </p>
                <Button size="sm" variant="outline" onClick={() => insightsQ.refetch()}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Try again
                </Button>
              </CardContent>
            </Card>
          ) : data && !data.configured ? (
            sites.length === 0 ? (
              <NoticeCard
                title="No verified site yet"
                body="Google Search Console is connected, but this Google account has no verified Search Console site yet. Verify your site in Search Console; it appears here within the hour, with no need to reconnect."
                cta={{ href: "/dashboard/integrations", label: "Go to Connected accounts" }}
              />
            ) : (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Connected · choose a site</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Google Search Console is connected. Choose which verified site to track to start
                    seeing insights.
                  </p>
                  <ul className="space-y-1">
                    {sites.map((s) => (
                      <li
                        key={s.siteUrl}
                        className="flex items-center justify-between gap-2 rounded border px-2 py-1"
                      >
                        <span className="font-mono text-xs">{s.siteUrl}</span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={chooseMut.isPending}
                          onClick={() => chooseMut.mutate(s.siteUrl)}
                        >
                          Use this site
                        </Button>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )
          ) : data && data.pending ? (
            <NoticeCard
              title="Gathering your data"
              body="We've connected to Search Console and the first sync is on its way. Check back shortly — or hit “Sync now”."
            />
          ) : data && data.connected ? (
            <>
              {/* ── What's happening digest ── */}
              {data.digest && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">What&apos;s happening</CardTitle>
                    <p className="text-sm">{data.digest.headline}</p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <TrendTile
                        icon={<MousePointerClick className="h-4 w-4" />}
                        label="Clicks"
                        value={num(data.digest.trend.clicks.now)}
                        delta={
                          data.digest.hasComparison
                            ? periodDelta(data.digest.trend.clicks.now, data.digest.trend.clicks.prev)
                            : null
                        }
                      />
                      <TrendTile
                        icon={<Eye className="h-4 w-4" />}
                        label="Impressions"
                        value={num(data.digest.trend.impressions.now)}
                        delta={
                          data.digest.hasComparison
                            ? periodDelta(data.digest.trend.impressions.now, data.digest.trend.impressions.prev)
                            : null
                        }
                      />
                      <TrendTile
                        icon={<Trophy className="h-4 w-4" />}
                        label="Avg. position"
                        value={data.digest.trend.avgPosition.now || "—"}
                        lowerIsBetter
                        delta={
                          data.digest.hasComparison
                            ? periodDelta(data.digest.trend.avgPosition.now, data.digest.trend.avgPosition.prev, {
                                absoluteOnly: true,
                                lowerIsBetter: true,
                                zeroIsMissing: true,
                                decimals: 1,
                                unit: "places",
                              })
                            : null
                        }
                      />
                    </div>

                    {data.digest.movements.length > 0 && (
                      <ul className="space-y-1.5">
                        {data.digest.movements.map((m, i) => (
                          <li key={`${m.kind}-${m.query}-${i}`} className="flex items-start gap-2 text-sm">
                            <span
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${MOVEMENT_STYLE[m.kind].dot}`}
                              aria-hidden
                            />
                            <span className="text-muted-foreground">
                              <span className="sr-only">{MOVEMENT_STYLE[m.kind].label}: </span>
                              {m.detail}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {!data.digest.hasComparison && (
                      <p className="text-xs text-muted-foreground">
                        We&apos;ll show movements versus about a week ago once there&apos;s a week of
                        history to compare against.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* ── Tier-2 "Explain this" (user-triggered, Peaks-metered) ── */}
              <ExplainCard surface="gsc" resource={data.siteUrl} />

              {/* ── Last 28 days against the 28 before ──
                  Only when the daily series holds 56 unbroken days. */}
              {clicksCompare && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <MousePointerClick className="h-4 w-4" />
                      Clicks: last 28 days against the 28 before
                    </CardTitle>
                    <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span>
                        {num(clicksCompare.currentTotal)} clicks, against {num(clicksCompare.previousTotal)}.
                      </span>
                      <DeltaChip
                        delta={periodDelta(clicksCompare.currentTotal, clicksCompare.previousTotal)}
                        label="Clicks"
                        vs="vs the 28 days before"
                        comparedWith="the 28 days before the last 28 days"
                      />
                    </p>
                  </CardHeader>
                  <CardContent>
                    <ComparisonChart rows={clicksCompare.rows} />
                  </CardContent>
                </Card>
              )}

              {/* ── Clicks trend ── */}
              {data.trend && data.trend.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <MousePointerClick className="h-4 w-4" />
                      Clicks trend
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                      Daily search clicks
                      {data.trendWindowDays ? `, last ${data.trendWindowDays} days` : ""}.
                    </p>
                  </CardHeader>
                  <CardContent>
                    <TrendChart
                      data={data.trend as unknown as Array<Record<string, string | number>>}
                      series={[{ key: "clicks", label: "Clicks" }]}
                    />
                  </CardContent>
                </Card>
              )}

              {/* ── Index health (URL Inspection) ── */}
              {data.health && data.health.checked > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <ShieldCheck className="h-4 w-4" />
                      Site health in Google
                    </CardTitle>
                    <p className="text-sm">{data.health.summary}</p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                      <span className="text-muted-foreground">
                        <span className="font-medium text-foreground">{data.health.indexed}</span> indexed
                      </span>
                      {data.health.notIndexed > 0 && (
                        <span className="text-destructive-on-tint">
                          <span className="font-medium">{data.health.notIndexed}</span> not indexed
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        <span className="font-medium text-foreground">{data.health.checked}</span> pages checked
                      </span>
                    </div>
                    {data.health.issues.length > 0 && (
                      <ul className="space-y-2">
                        {data.health.issues.map((iss, i) => (
                          <li key={`${iss.kind}-${iss.url}-${i}`} className="rounded-md border p-3">
                            <div className="flex items-start justify-between gap-3">
                              {/* ★SANITISED THROUGH THE SAME LIB AS THE WORKLIST LINK.
                                  Pre-existing, and untouched by this feature — but
                                  `cnt_site_graph.health.index` is written by the same
                                  raw-insert path from the same unvalidated source, so
                                  once one link on this page is documented as defended
                                  and the one above it is not, the defence is decorative.
                                  A URL we cannot vouch for renders as plain text, which
                                  still tells the customer which page has the problem. */}
                              <HealthIssueLink url={iss.url} title={iss.title} />
                              <Badge variant="outline" className="shrink-0 text-xs">
                                {HEALTH_ISSUE_LABEL[iss.kind]}
                              </Badge>
                            </div>
                            <p className="mt-1 text-sm text-muted-foreground">{iss.detail}</p>
                            <p className="mt-1 text-sm">
                              <span className="font-medium">Do this: </span>
                              {iss.recommendation}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* ── Action worklist ── */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">What to do next</h2>
                  {data.siteUrl && (
                    <span className="font-mono text-xs text-muted-foreground">{data.siteUrl}</span>
                  )}
                </div>

                {data.actions.length === 0 ? (
                  <NoticeCard
                    title="No actions right now"
                    body="Once your pages gather enough search impressions, we'll surface the highest-impact things to do here."
                  />
                ) : (
                  data.actions.map((a, i) => (
                    <ActionCard
                      key={`${a.query}-${i}`}
                      action={a}
                      property={data.siteUrl ?? property}
                    />
                  ))
                )}

                {data.locked > 0 && (
                  <Card className="border-dashed">
                    <CardContent className="flex items-center justify-between gap-4 py-4">
                      <div className="flex items-center gap-3">
                        <Lock className="h-4 w-4 text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">
                          <strong className="text-foreground">{data.locked} more</strong> ranked
                          actions are ready on the Content plan.
                        </p>
                      </div>
                      <Button asChild size="sm">
                        <Link href="/dashboard/plans">
                          Unlock all
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                )}
              </div>
            </>
          ) : null}

          {/* ── Connection detail (verified sites) ── */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-base">Connection</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  {status?.account?.name ?? status?.account?.externalId}
                  {status?.lastSyncAt && (
                    <span className="ml-2">
                      · Last sync {new Date(status.lastSyncAt).toLocaleString()}
                    </span>
                  )}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              <strong className="mb-1 block text-sm">Verified properties</strong>
              {sites.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No verified Search Console site for this account yet. Once you verify one, it
                  appears here within the hour.{" "}
                  <a
                    href="https://search.google.com/search-console"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    Verify a domain
                    <ExternalLink className="ml-1 inline h-3 w-3" />
                  </a>
                </p>
              ) : (
                <ul className="space-y-1">
                  {sites.map((s) => (
                    <li
                      key={s.siteUrl}
                      className="flex items-center justify-between rounded border px-2 py-1"
                    >
                      <span className="font-mono text-xs">{s.siteUrl}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">
                          {s.permissionLevel}
                        </Badge>
                        {data?.siteUrl === s.siteUrl && <Badge className="text-xs">Active</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </PageShell>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────

function NoticeCard({
  title,
  body,
  cta,
}: {
  title: string;
  body: string;
  cta?: { href: string; label: string };
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{body}</p>
        {cta && (
          <Button asChild size="sm" variant="outline">
            <Link href={cta.href}>
              {cta.label}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/** The digest compares the latest stored 28-day slice with the one stored about a week earlier. */
const GSC_VS = "vs about a week ago";
const GSC_SPOKEN = "about a week ago";

function TrendTile({
  icon,
  label,
  value,
  delta,
  lowerIsBetter,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  /** Null when the api has no earlier slice to compare with. */
  delta: PeriodDelta | null;
  lowerIsBetter?: boolean;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <DeltaChip
        delta={delta}
        label={label}
        vs={GSC_VS}
        comparedWith={GSC_SPOKEN}
        lowerIsBetter={lowerIsBetter}
        className="mt-1"
      />
    </div>
  );
}

/**
 * A health-issue URL, linked only when it is safe to link.
 *
 * Same rule as the worklist's page link: an href we did not author, from a
 * collection with no validator, must be an http(s) URL or it is not an href at
 * all. Unlinkable, the title or the raw string still identifies the page.
 */
function HealthIssueLink({ url, title }: { url: string; title?: string }) {
  const page = describeActionPage(url);
  // ★THE TEXT IS SANITISED TOO, NOT ONLY THE href. A first version of this
  // component checked the URL and then printed `title || url` raw — so a
  // right-to-left override in a page TITLE reordered the visible label over a
  // link pointing somewhere else, which is precisely the attack readablePath
  // exists to stop, left open on the very link added to close the gap.
  // A title is not a path, so it is stripped but never percent-decoded.
  const text = title ? stripUnsafeText(title) : (page?.label ?? stripUnsafeText(url));
  if (!page) {
    return <span className="truncate font-mono text-xs text-muted-foreground">{text}</span>;
  }
  return (
    <a
      href={page.href}
      target="_blank"
      rel="noopener noreferrer"
      className="truncate font-mono text-xs underline"
      title={page.href}
    >
      {text}
    </a>
  );
}

function ActionCard({ action: a, property }: { action: SearchAction; property?: string }) {
  // Safety and readability both live in the lib — see its header. The card
  // renders what it returns and decides nothing.
  const page = describeActionPage(a.url, property);
  return (
    <Card>
      <CardContent className="space-y-2 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-chart-4" />
            <span className="text-sm font-semibold">{a.headline}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="outline" className="text-xs">
              {ACTION_LABEL[a.type]}
            </Badge>
            <Badge className={`text-xs ${IMPACT_STYLE[a.impact]}`}>{a.impact} impact</Badge>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{a.detail}</p>
        <p className="text-sm">
          <span className="font-medium">Do this: </span>
          {a.recommendation}
        </p>
        {/* ── The page this applies to ──
            ★DIRECTLY UNDER "Do this", because it is part of the instruction
            rather than another statistic — "rewrite the title" and "on THIS
            page" are one thought. Absent, the card is exactly what it was. */}
        {page && (
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
            <span className="font-medium">On this page: </span>
            <a
              href={page.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-sm text-chart-4 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chart-4"
              title={page.href}
            >
              {/* ★ONE ADDRESS, NOT TWO WORDS. `gap` on the anchor put a visible
                  space between the host and the path — `elsewhere.com /post`.
                  Host and label share a span with no gap between them.
                  ★AND IT TRUNCATES: the label is a 48-character unbreakable mono
                  string, which at min-content width overflows a card interior on
                  a 360px phone. `min-w-0` lets the flex child shrink; the
                  sibling link above solves it the same way. */}
              <span className="truncate font-mono text-xs">
                {page.foreignHost && (
                  <span className="text-muted-foreground">{page.foreignHost}</span>
                )}
                {page.label}
              </span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>Position {a.position}</span>
          <span>{num(a.impressions)} impressions</span>
          <span>{a.ctrPct}% CTR</span>
          {a.estMonthlyClicks > 0 && (
            <span className="text-foreground">~{num(a.estMonthlyClicks)} clicks/mo upside</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
