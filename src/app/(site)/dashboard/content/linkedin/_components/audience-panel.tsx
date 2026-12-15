"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Building2,
  ExternalLink,
  Loader2,
  MessageSquare,
  SmilePlus,
  Users,
  X,
} from "lucide-react";
import {
  linkedInContentApi,
  type EngagerScore,
  type EngagersResponse,
  type LinkedInAuthor,
  type LinkedInIdentity,
  type LinkedInReactionType,
} from "@/lib/api/linkedin-content";
import { ActorAvatar, actorDisplayName } from "./engage-shared";
import { useLinkedInIdentity } from "./composer-identity";
import { RetentionFootnote } from "./retention-footnote";
import {
  CommunityPulse,
  ResponseHealth,
  WhoFollows,
  CommunityTopics,
  useAudienceSummary,
} from "./audience-blocks";

const COMMENT_MAX = 1250; // LinkedIn comment cap (mirrors the api route)
const HAS_ORG_SCOPE = "w_organization_social";

/** The reactions LinkedIn accepts (MAYBE is deprecated → excluded), with the
 *  UI label/emoji LinkedIn shows for each. */
const REACTIONS: ReadonlyArray<{ type: LinkedInReactionType; label: string; emoji: string }> = [
  { type: "LIKE", label: "Like", emoji: "👍" },
  { type: "PRAISE", label: "Celebrate", emoji: "👏" },
  { type: "EMPATHY", label: "Love", emoji: "❤️" },
  { type: "INTEREST", label: "Insightful", emoji: "💡" },
  { type: "APPRECIATION", label: "Support", emoji: "🙌" },
  { type: "ENTERTAINMENT", label: "Funny", emoji: "😄" },
];
const REACTION_LABEL: Record<LinkedInReactionType, string> = Object.fromEntries(
  REACTIONS.map((r) => [r.type, r.label]),
) as Record<LinkedInReactionType, string>;

/** An "engage as" choice — the member, or a managed org page. */
export interface EngageAsOption {
  key: string;
  label: string;
  author: LinkedInAuthor;
}

/**
 * Build the "engage as" options + the default key for an engager — pure +
 * tested. Always offers the member ("You"); adds each managed org page when the
 * connection holds `w_organization_social`. Defaults to the brand page that
 * AUTHORED the post the engager commented on (so replying/reacting defaults to
 * the brand on the brand's own post), falling back to the member otherwise.
 */
export function buildEngageAsOptions(
  identity:
    | {
        scopes: string[];
        person: { name: string | null };
        pages: ReadonlyArray<{ id: string; name: string }>;
      }
    | undefined,
  postAuthorUrn: string,
): { options: EngageAsOption[]; defaultKey: string } {
  const options: EngageAsOption[] = [
    {
      key: "person",
      label: identity?.person.name ? `You (${identity.person.name})` : "You",
      author: { type: "person" },
    },
  ];
  const hasOrgScope = identity?.scopes.includes(HAS_ORG_SCOPE) ?? false;
  if (hasOrgScope && identity) {
    for (const p of identity.pages) {
      options.push({
        key: `org:${p.id}`,
        label: p.name || `Page ${p.id}`,
        author: { type: "org", pageId: p.id },
      });
    }
  }

  let defaultKey = "person";
  const m = /^urn:li:organization:(\d+)$/.exec(postAuthorUrn);
  if (m && hasOrgScope && options.some((o) => o.key === `org:${m[1]}`)) {
    defaultKey = `org:${m[1]}`;
  }
  return { options, defaultKey };
}

/** Map an engagement-write failure to friendly toast copy — never leak the raw
 *  LinkedIn/transport string. 403 RECONNECT_REQUIRED nudges the reconnect.
 *  Exported for unit testing. */
export function engageErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "RECONNECT_REQUIRED" || err.code === "NOT_CONNECTED" || err.status === 403) {
      return "Reconnect LinkedIn to reply and react (it needs the latest permissions).";
    }
    if (err.status === 429) return "LinkedIn is rate-limiting — try again in a moment.";
  }
  return "Couldn't reach LinkedIn. Please try again.";
}

/**
 * AudiencePanel — surfaces the AQS Tier C ranking of recent LinkedIn
 * engagers (people who commented on the business's posts).
 *
 * Tier C is the deterministic floor — frequency × recency × reactions
 * — that ships without LinkedIn People Search enrichment. The badge
 * shows "AQS · rules" so the user can tell when the score is the
 * deterministic floor; when Tier B (profile enrichment) lands, the
 * badge will read "AQS · enriched" without any code change to this
 * panel beyond rendering the resolved name/title instead of the URN.
 *
 * No deep-link to the engager's LinkedIn profile yet — the raw URN's
 * id-portion isn't a vanity handle, so a constructed link would land
 * on a "not found" most of the time. The link unlocks with Tier B
 * enrichment (which returns the public profile URL alongside the
 * name).
 */
/** How much history the pulse and response-health blocks cover. Capped at
 *  the rollup collection's own one-year TTL — asking for more cannot
 *  return more. */
const WINDOWS = [7, 30, 90] as const;

/**
 * The Audience tab — four blocks, replacing what used to be a single
 * 48-hour engager list.
 *
 * ── ★THREE OF THEM COST NOTHING, AND ONE DOES ────────────────────────
 * Pulse, response health and the engager ranking all read our own Mongo.
 * "Who follows" is a live LinkedIn call against a ~500/day app-wide
 * budget shared with the thread panel and the reactions list, which is
 * why it is fetched once per tab open and never polled.
 *
 * The window selector applies only to the first two: the engager
 * ranking has its own retention-bound lookback, and follower
 * demographics are a lifetime snapshot with no window at all. Wiring one
 * control to all three would imply a consistency the data does not have.
 */
export function AudiencePanel() {
  const [days, setDays] = useState<number>(30);
  const summary = useAudienceSummary(days);
  // Follower demographics are per Company Page and the route requires the
  // id. Shares the cached ["linkedin-me"] query with the composer, so this
  // costs no extra round trip.
  const { data: identity } = useLinkedInIdentity();
  // ★THE ACTIVE PAGE, NOT `pages[0]`. Who Follows takes an explicit Page and
  // was handed whichever one LinkedIn happened to return first — so on a
  // two-Page business this block described a different brand than the engager
  // list and the pulse chart directly above it, with nothing on screen saying
  // the two headings meant different Pages. `activePageId` is resolved and
  // validated server-side so the client cannot reach a different answer than
  // the queries did; the `pages[0]` fallback survives only for an API deploy
  // that predates the field, where nothing is scoped anyway.
  const orgPageId = identity?.activePageId ?? identity?.pages?.[0]?.id;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1">
        {WINDOWS.map((w) => (
          <Button
            key={w}
            type="button"
            size="sm"
            variant={days === w ? "secondary" : "ghost"}
            className="h-7 px-2.5 text-xs"
            onClick={() => setDays(w)}
          >
            {w}d
          </Button>
        ))}
      </div>

      <CommunityPulse
        summary={summary.data}
        loading={summary.isLoading}
        error={summary.error}
      />
      <ResponseHealth
        summary={summary.data}
        loading={summary.isLoading}
        error={summary.error}
      />
      <CommunityTopics
        summary={summary.data}
        loading={summary.isLoading}
        error={summary.error}
      />
      <TopEngagersBlock />
      <WhoFollows orgPageId={orgPageId} />
    </div>
  );
}

/**
 * Top engagers' own window — separate from the pulse's 7/30/90 because it reads
 * two different stores (see `AudiencePanel`'s note on one control for all).
 *
 *  - 90 days: everyone seen in that time, ranked on every comment, reshare and
 *    mention we have recorded from them. This answers "who are my most engaged
 *    followers", so it is the default.
 *  - 48 hours: the comments themselves — text, reply and react in place — for
 *    the active Page. LinkedIn lets us keep comment content no longer.
 */
const ENGAGER_WINDOWS = [
  { days: 90, label: "90 days" },
  { days: 2, label: "48 hours" },
] as const;

/** The line under "Top engagers". Exported for tests. */
export function engagersSummary(data: EngagersResponse): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (data.source === "long_window") {
    const parts = [
      data.totalComments > 0 ? plural(data.totalComments, "comment") : null,
      (data.totalReposts ?? 0) > 0 ? plural(data.totalReposts ?? 0, "repost") : null,
      (data.totalMentions ?? 0) > 0 ? plural(data.totalMentions ?? 0, "mention") : null,
    ].filter(Boolean);
    return `${plural(data.distinctActors, "person").replace("persons", "people")} active in the last ${formatLookback(data.lookbackDays)}${parts.length ? ` · ${parts.join(", ")}` : ""}`;
  }
  return `${plural(data.totalComments, "comment")} across ${plural(data.distinctActors, "engager")} in the last ${formatLookback(data.lookbackDays)}`;
}

function TopEngagersBlock() {
  const [days, setDays] = useState<number>(ENGAGER_WINDOWS[0].days);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["linkedin-engagers", days],
    queryFn: () => linkedInContentApi.engagers({ days }),
    // Switching window keeps the current list on screen until the other
    // arrives, so the toggle never drops the panel to a skeleton under the
    // finger that pressed it.
    placeholderData: keepPreviousData,
    retry: (failureCount, err) => {
      // 403 (no business selected) is expected — render the empty
      // state. Transient errors get the default retry.
      if (err instanceof ApiError && err.status === 403) return false;
      return failureCount < 2;
    },
    staleTime: 5 * 60_000,
    // ★`refetchOnMount: false` USED TO SIT HERE, and with
    // refetchOnWindowFocus:false it made this panel UNREFRESHABLE inside a
    // session — which is the other half of "likes and comments aren't
    // updating". The reasoning it carried ("the user can hard-refresh") was
    // the bug: nothing in the UI says a hard refresh is required, so a panel
    // that never updates reads as a panel with nothing to show. Same removal
    // the Library feed already got.
    //
    // The aggregation this endpoint runs is real, which is what `staleTime`
    // is for: a remount inside five minutes still serves the cache and costs
    // nothing. Beyond it, one query is the correct price for a number that
    // claims to be current.
    refetchOnWindowFocus: false,
  });

  // Identity (member + managed pages) for the "engage as" picker. Shares the
  // cached ["linkedin-me"] query with the composer, so no extra round-trip.
  // `undefined` while loading → rows fall back to person-only.
  const { data: identity } = useLinkedInIdentity();

  // Surface transient errors in the dev console so we can debug
  // network/parse failures (raw TypeError from fetch, PARSE_ERROR from
  // a 500 with non-JSON body). The user-facing toast intentionally
  // doesn't echo err.message — provider/network strings leak internals.
  if (isError && !(error instanceof ApiError && error.status === 403)) {
    console.error("[AudiencePanel] engagers query failed:", error);
  }

  if (isLoading) {
    return <AudiencePanelSkeleton />;
  }

  // In every branch below, so the toggle never disappears — an empty 48-hour
  // list must still offer the way back to 90 days.
  const controls = (
    <div className="flex items-center gap-1">
      {ENGAGER_WINDOWS.map((w) => (
        <Button
          key={w.days}
          type="button"
          size="sm"
          variant={days === w.days ? "secondary" : "ghost"}
          className="h-7 px-2.5 text-xs"
          onClick={() => setDays(w.days)}
        >
          {w.label}
        </Button>
      ))}
    </div>
  );

  if (isError) {
    if (error instanceof ApiError && error.status === 403) {
      return (
        <PanelShell controls={controls}>
          <EmptyBody
            title="Pick a business to see your top engagers"
            body="Once a business is selected, we'll rank the people who comment on, reshare and mention its LinkedIn posts."
          />
        </PanelShell>
      );
    }
    return (
      <PanelShell controls={controls}>
        <EmptyBody
          title="Couldn't load engagers"
          body="Try refreshing in a moment. If the problem persists, check your LinkedIn connection."
        />
      </PanelShell>
    );
  }

  const longWindow = data?.source === "long_window";

  if (!data || data.engagers.length === 0) {
    return (
      <PanelShell controls={controls}>
        <EmptyBody
          title="No engagers yet"
          body={
            // From the RESPONSE, not the toggle: while the other window loads,
            // `keepPreviousData` still shows this one's result.
            (data?.lookbackDays ?? days) > 2
              ? "When people comment on, reshare or mention your LinkedIn posts, they'll show here, ranked by how often and how recently they engage."
              : "No comments in the last 48 hours. Switch to 90 days to see everyone who has engaged."
          }
        />
      </PanelShell>
    );
  }

  return (
    <PanelShell controls={controls} summary={engagersSummary(data)}>
      {/* The kill switch, said once at the top rather than implied by a
          list of "A member" rows. Off is a different fact from expired,
          and only the server knows which — see EngagersResponse.
          ★`=== false`, never falsiness: the field is absent on an api that
          predates it, and b2c deploys independently — announcing "names
          are switched off" on a deployment where they are merely not
          implemented yet would be a confident lie. */}
      {data.identityEnabled === false && (
        <p className="mb-3 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Commenter names are turned off right now, so everyone shows as
          &ldquo;A member&rdquo;. Replies and reactions still work.
        </p>
      )}
      <ol className="divide-y">
        {data.engagers.map((engager, i) => (
          <EngagerRow key={engager.actorUrn} engager={engager} rank={i + 1} identity={identity} />
        ))}
      </ol>
      {longWindow ? (
        <RetentionFootnote>
          Everyone active in the last {formatLookback(data.lookbackDays)}, ranked
          on every comment, reshare and mention we have recorded from them. Pages
          you have switched off aren&rsquo;t counted. Nor are likes: LinkedIn doesn&rsquo;t
          say who liked a post. LinkedIn lets us keep names for 24 hours, so most
          people here show as &ldquo;A member&rdquo;.
        </RetentionFootnote>
      ) : (
        <RetentionFootnote>
          Comments are scored over the lookback window LinkedIn permits (48
          hours). Names are held for 24 hours, so the older half of this list
          shows as &ldquo;A member&rdquo;.
        </RetentionFootnote>
      )}
    </PanelShell>
  );
}

/** Render lookbackDays in the form a non-technical user reasons about.
 *  2 = "48 hours" (the post-R1.2 default aligned with LinkedIn's 48h
 *  Members' Social Activity ceiling); 1 is rendered as "24 hours" for
 *  the corner case where ops overrides `?days=1`; everything else falls
 *  through to "N days". Keeps the summary readable while letting ops
 *  override the window without the UI claiming a different number. */
function formatLookback(days: number): string {
  if (days === 2) return "48 hours";
  if (days === 1) return "24 hours";
  return `${days} days`;
}

function PanelShell({
  children,
  summary,
  controls,
}: {
  children: React.ReactNode;
  summary?: string;
  controls?: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-base leading-none font-semibold">
              Top engagers
            </h3>
            <Badge
              variant="outline"
              className="text-micro uppercase tracking-wide"
              title="Ranked on how often and how recently people engage — comments, reshares and mentions — and the reactions their comments earn. Profile enrichment (job title, seniority, ICP match) ships next."
            >
              AQS · rules
            </Badge>
          </div>
          {controls}
        </div>
        {summary ? (
          <p className="mt-1 text-xs text-muted-foreground">{summary}</p>
        ) : null}
      </CardHeader>
      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  );
}

function EmptyBody({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-md border border-dashed bg-muted/20 px-4 py-6 text-center text-sm">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{body}</p>
    </div>
  );
}

function EngagerRow({
  engager,
  rank,
  identity,
}: {
  engager: EngagerScore;
  rank: number;
  identity: LinkedInIdentity | undefined;
}) {
  const ActorIcon = engager.actorType === "org" ? Building2 : Users;
  const actorLabel =
    engager.actorType === "org" ? "Company page" : "Person";
  // ★THE SHORT ID IS NOW THE FALLBACK, NOT THE HEADLINE.
  //
  // It used to BE the identity: every row read "Person · 4bcd…wxyz",
  // because nothing on the server had ever fetched a name for the people
  // this panel ranks. It stays only for the rows that still have no
  // decoration, where two anonymous engagers otherwise look like one.
  const urnTail = engager.actorUrn.split(":").pop() ?? "";
  const shortId = urnTail.length > 12 ? `${urnTail.slice(0, 4)}…${urnTail.slice(-4)}` : urnTail;
  const profile = engager.actorProfile;
  const named = Boolean(profile?.displayName);

  const recencyLabel = formatRecency(engager.signals.daysSinceLastComment);

  // Engage-back affordances (CMA B3). Reacting needs only the comment URN;
  // replying additionally needs the parent post URN.
  const commentUrn = engager.signals.lastCommentUrn;
  const parentPostUrn = engager.signals.lastParentPostUrn;
  const canReact = commentUrn.length > 0;
  const canReply = canReact && parentPostUrn.length > 0;

  // "Engage as" — the member, or a managed page (defaulting to the brand page
  // that authored the post). `authorKey === null` means "follow the default",
  // so it stays in sync if identity loads after first render; a user pick pins it.
  const { options: authorOptions, defaultKey } = useMemo(
    () => buildEngageAsOptions(identity, engager.signals.lastParentPostAuthorUrn),
    [identity, engager.signals.lastParentPostAuthorUrn],
  );
  const [authorKey, setAuthorKey] = useState<string | null>(null);
  const effectiveKey = authorKey ?? defaultKey;
  // Resolve to a real option (falling back to person/options[0] if a pinned key
  // vanished after an identity refetch) and drive BOTH the mutation author AND
  // the Select value off it — so the trigger can never show a stale/blank key.
  const selected = authorOptions.find((o) => o.key === effectiveKey) ?? authorOptions[0];
  const selectedAuthor: LinkedInAuthor = selected.author;

  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [reactOpen, setReactOpen] = useState(false);
  const [reactedType, setReactedType] = useState<LinkedInReactionType | null>(null);

  const react = useMutation({
    mutationFn: (reactionType: LinkedInReactionType) =>
      linkedInContentApi.createReaction(commentUrn, { author: selectedAuthor, reactionType }),
    onSuccess: (_data, reactionType) => {
      setReactedType(reactionType);
      setReactOpen(false);
      toast.success(`Reacted: ${REACTION_LABEL[reactionType]}`);
    },
    onError: (err) => toast.error(engageErrorMessage(err)),
  });

  const reply = useMutation({
    mutationFn: (text: string) =>
      linkedInContentApi.createComment(parentPostUrn, {
        author: selectedAuthor,
        text,
        parentCommentUrn: commentUrn,
      }),
    onSuccess: () => {
      setReplyOpen(false);
      setReplyText("");
      toast.success("Reply posted.");
    },
    onError: (err) => toast.error(engageErrorMessage(err)),
  });

  const trimmedReply = replyText.trim();
  const replyDisabled = reply.isPending || trimmedReply.length === 0 || trimmedReply.length > COMMENT_MAX;
  const showAuthorPicker = authorOptions.length > 1;

  return (
    <li className="flex items-start gap-3 py-3">
      <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
        {rank}.
      </span>
      <ActorAvatar profile={profile} className="mt-0.5 size-7" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="min-w-0 truncate text-sm font-medium">
            {actorDisplayName(profile)}
          </span>
          {profile?.vanityName ? (
            <a
              href={`https://www.linkedin.com/in/${profile.vanityName}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground"
              aria-label="View profile on LinkedIn"
            >
              <ExternalLink className="size-3" />
            </a>
          ) : null}
          {/* ★NOT ON EVERY ROW. "Company page" changes how a comment reads
              and is knowable from the URN even when the name is not, so it
              always earns its place. "Person" beside a real name and a
              headline says nothing — it is only worth showing while the row
              is anonymous, where it is the one thing we do know. */}
          {engager.actorType === "org" || !named ? (
            <span className="inline-flex items-center gap-1 text-micro text-muted-foreground">
              <ActorIcon className="size-3 shrink-0" />
              {actorLabel}
            </span>
          ) : null}
          {/* Only while nameless: beside a real name the internal id is
              noise, and two rows for the same person are no longer a risk
              worth spending a line on. */}
          {named ? null : (
            <span className="font-mono text-micro text-muted-foreground">
              · {shortId}
            </span>
          )}
        </div>
        {profile?.headline ? (
          <p className="truncate text-xs text-muted-foreground" title={profile.headline}>
            {profile.headline}
          </p>
        ) : null}
        {engager.signals.lastCommentText ? (
          <p
            className="line-clamp-2 text-xs text-muted-foreground"
            title={engager.signals.lastCommentText}
          >
            “{engager.signals.lastCommentText}”
          </p>
        ) : null}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-micro text-muted-foreground">
          {/* The 48-hour view is comments only, so its count always shows;
              the long view hides a zero so a reshare-only person does not
              read "0 comments" first. */}
          {engager.signals.commentCount > 0 || engager.signals.repostCount === undefined ? (
            <span>
              <span className="font-medium text-foreground">
                {engager.signals.commentCount}
              </span>{" "}
              comment{engager.signals.commentCount === 1 ? "" : "s"}
            </span>
          ) : null}
          {(engager.signals.repostCount ?? 0) > 0 ? (
            <span>
              <span className="font-medium text-foreground">
                {engager.signals.repostCount}
              </span>{" "}
              repost{engager.signals.repostCount === 1 ? "" : "s"}
            </span>
          ) : null}
          {(engager.signals.mentionCount ?? 0) > 0 ? (
            <span>
              <span className="font-medium text-foreground">
                {engager.signals.mentionCount}
              </span>{" "}
              mention{engager.signals.mentionCount === 1 ? "" : "s"}
            </span>
          ) : null}
          {engager.signals.totalReactions > 0 ? (
            <span>
              <span className="font-medium text-foreground">
                {engager.signals.totalReactions}
              </span>{" "}
              reaction{engager.signals.totalReactions === 1 ? "" : "s"}
            </span>
          ) : null}
          <span>last · {recencyLabel}</span>
        </div>

        {/* Engage-back actions — only when we have the comment URN to act on. */}
        {canReact ? (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            <Popover open={reactOpen} onOpenChange={setReactOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 px-2 text-xs"
                  disabled={react.isPending}
                  aria-busy={react.isPending}
                >
                  {react.isPending ? (
                    <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <SmilePlus className="size-3.5" />
                  )}
                  {reactedType ? `Reacted · ${REACTION_LABEL[reactedType]}` : "React"}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-1">
                <div className="flex gap-0.5">
                  {REACTIONS.map((r) => (
                    <button
                      key={r.type}
                      type="button"
                      onClick={() => react.mutate(r.type)}
                      disabled={react.isPending}
                      className="flex flex-col items-center rounded-md px-2 py-1 text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      title={r.label}
                      aria-label={`React: ${r.label}`}
                    >
                      <span className="text-base leading-none">{r.emoji}</span>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            {canReply ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs"
                onClick={() => setReplyOpen((o) => !o)}
                aria-expanded={replyOpen}
              >
                <MessageSquare className="size-3.5" />
                Reply
              </Button>
            ) : null}
            {showAuthorPicker ? (
              <Select value={selected.key} onValueChange={setAuthorKey}>
                <SelectTrigger
                  className="h-7 w-auto gap-1 border-none px-2 text-xs text-muted-foreground shadow-none"
                  aria-label="Engage as"
                >
                  <span className="text-micro">as</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {authorOptions.map((o) => (
                    <SelectItem key={o.key} value={o.key} className="text-xs">
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </div>
        ) : null}

        {replyOpen && canReply ? (
          <div className="space-y-1.5 pt-1">
            <Textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write a reply…"
              rows={2}
              maxLength={COMMENT_MAX}
              className="resize-none text-sm"
              aria-label="Reply to this comment"
            />
            <div className="flex items-center justify-between">
              <span className="text-micro tabular-nums text-muted-foreground">
                {replyText.length}/{COMMENT_MAX}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setReplyOpen(false);
                    setReplyText("");
                  }}
                >
                  <X className="size-3.5 mr-1" /> Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => reply.mutate(trimmedReply)}
                  disabled={replyDisabled}
                  aria-busy={reply.isPending}
                >
                  {reply.isPending ? "Posting…" : "Reply"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      <div className="shrink-0 text-right">
        <div
          className="font-mono text-base font-semibold tabular-nums"
          title={`Frequency ${engager.breakdown.frequency} / 40 · Recency ${engager.breakdown.recency} / 30 · Reactions ${engager.breakdown.reactions} / 30`}
        >
          {engager.score}
        </div>
        <div className="text-micro uppercase tracking-wide text-muted-foreground">
          / 100
        </div>
      </div>
    </li>
  );
}

/**
 * Friendly relative time for last-comment recency. Granularity matches
 * what the user reasons about ("3 days ago" not "73 hours ago"). The
 * server already gives us `daysSinceLastComment` so we don't re-derive
 * the wall clock here.
 */
function formatRecency(daysSinceLast: number): string {
  if (daysSinceLast <= 0) return "today";
  if (daysSinceLast === 1) return "yesterday";
  if (daysSinceLast < 7) return `${daysSinceLast}d ago`;
  if (daysSinceLast < 30) {
    const weeks = Math.floor(daysSinceLast / 7);
    return `${weeks}w ago`;
  }
  if (daysSinceLast < 365) {
    const months = Math.floor(daysSinceLast / 30);
    return `${months}mo ago`;
  }
  const years = Math.floor(daysSinceLast / 365);
  return `${years}y ago`;
}

function AudiencePanelSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-5 w-20" />
        </div>
        <Skeleton className="mt-2 h-3 w-64" />
      </CardHeader>
      <CardContent className="pt-0">
        <ol className="divide-y">
          {Array.from({ length: 4 }).map((_, i) => (
            <li key={i} className="flex items-start gap-3 py-3">
              <Skeleton className="h-4 w-4 shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-full max-w-md" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-10 w-10 shrink-0" />
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
