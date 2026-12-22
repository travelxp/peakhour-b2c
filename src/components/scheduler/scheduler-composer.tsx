"use client";

/**
 * <SchedulerComposer /> — opinionated composition of the 8 scheduler
 * primitives into a complete "schedule this content" form.
 *
 * Caller passes:
 *   - the content payload (source + per-channel payload snapshots),
 *   - the available channels (typically intersection of recommender
 *     output + connected channels),
 *   - a `onScheduled(plan)` callback for after commit.
 *
 * This is the "scheduler glue" for the b2c repurpose sheet, the
 * Beehiiv composer, and any other surface that wants the full
 * schedule UX without re-assembling primitives. The pure
 * <CalendarView /> stays on the /dashboard/calendar page (PR 7).
 *
 * Renders top-to-bottom:
 *   1. Channel target list (read-only badges per channel)
 *   2. <ScheduleTimePicker /> for the anchor
 *   3. <StaggerStrategyChooser /> chips
 *   4. <TimezoneBanner /> when audience tz differs from user tz
 *   5. <ScheduleConfirmCard /> with live preview
 *   6. <ScheduleConflictWarning /> when the smart-time engine adjusted
 *   7. Commit button + auto-approve checkbox (gated by plan tier)
 */

import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import { useSeededZone } from "./use-seeded-zone";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarPlus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { scheduler } from "@/lib/scheduler/client";
import type {
  ChannelKey,
  CommitPlanRequest,
  CommitPlanResponse,
  StaggerStrategy,
  ScheduleSourceType,
} from "@/lib/scheduler/types";
import { ScheduleTimePicker } from "./schedule-time-picker";
import { StaggerStrategyChooser } from "./stagger-strategy-chooser";
import { ScheduleConfirmCard } from "./schedule-confirm-card";
import { ScheduleConflictWarning } from "./schedule-conflict-warning";
import { TimezoneBanner } from "./timezone-banner";
import { ChannelIconCompact } from "@/components/brand/channel-icon";
import { useSchedulePreview } from "./use-schedule-preview";
import { useBestTimes } from "./use-best-times";
import { useSchedulerEntitlements } from "./use-scheduler-entitlements";
import { AUTO_APPROVE_CALLOUT, showAutoApproveCallout } from "./auto-approve-callout";
import { LocalPostOptions } from "./local-post-options";
import { LISTING_CHANNEL, useListingTarget } from "./use-listing-target";
import { emptyListingDraft, listingProblems, type ListingDraft } from "@/lib/local-post";
import { listingPlanTarget, resolveListingLocation, shouldOfferListing } from "@/lib/listing-target";
import { UpgradeCallout } from "./upgrade-callout";
import { channelDisplayName } from "@/lib/scheduler/format";

export interface SchedulerComposerProps {
  /** Source-content reference for the plan. */
  source: {
    sourceType: ScheduleSourceType;
    sourceRef?: string;
    sourceTextHash: string;
  };
  /** Optional title (overrides server-side fallback). */
  title?: string;
  /** Channels to schedule + their pre-built payloads. */
  channels: {
    channel: ChannelKey;
    connectionId?: string;
    preferredLocalTime?: string;
    publishViaReminder?: boolean;
    payload: CommitPlanRequest["channels"][number]["payload"];
  }[];
  /**
   * Explicit override for the auto-approve affordance. When omitted,
   * the composer reads from /v1/scheduler/entitlements and only
   * surfaces the checkbox when `schedulerFeatures.autoApprove` is
   * true. Passing `true` here forces it visible regardless (useful
   * for staging / preview pages); passing `false` hides it.
   */
  canAutoApprove?: boolean;
  /** Initial anchor — defaults to the next round hour. */
  initialAnchor?: Date;
  /** Initial timezone — defaults to detected. */
  initialTimezone?: string;
  /** Called after a successful commit; the parent typically closes
   *  the sheet or navigates to /dashboard/calendar. */
  onScheduled?: (result: CommitPlanResponse) => void;
  /**
   * Override for the commit call. Defaults to `scheduler.commitPlan`
   * (POST /v1/scheduler/plans). Surfaces that need the commit to run
   * through a different endpoint — e.g. the News Desk approve, which
   * POSTs to /v1/content/ideas/:id/approve-schedule so the idea status
   * flip and the plan commit happen atomically server-side — pass their own
   * function. It receives the exact body the composer would have sent
   * and must return the same CommitPlanResponse shape.
   */
  commit?: (body: CommitPlanRequest) => Promise<CommitPlanResponse>;
  /** Override the commit button label (default "Schedule"). */
  submitLabel?: string;
  /**
   * Force the "also post this to Google" panel on or off.
   *
   * Default (undefined) is ON for a surface using the standard commit, and OFF
   * for one that passes its own `commit` — see the note beside `offerListing`
   * in the body: an override means the payload contract belongs to the caller's
   * endpoint, and dropping the listing payload silently publishes the wrong
   * text to a merchant's storefront.
   *
   * The composer asks `useListingTarget()` for itself, so every ordinary
   * compose surface gains the option without wiring — which is what makes
   * "social and Google in ONE action" true everywhere rather than on one
   * screen. Pass `false` to opt an override surface back in once its endpoint
   * carries `payload` through.
   */
  hideListingOption?: boolean;
  className?: string;
}

function defaultAnchor(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

export function SchedulerComposer({
  source,
  title,
  channels,
  canAutoApprove,
  initialAnchor,
  initialTimezone,
  onScheduled,
  commit,
  submitLabel,
  hideListingOption,
  className,
}: SchedulerComposerProps) {
  const [anchor, setAnchor] = useState<Date>(initialAnchor ?? defaultAnchor());
  const listingTarget = useListingTarget();
  /**
   * ★★A `commit` OVERRIDE HIDES THE PANEL, AND THIS IS THE FINDING THAT
   * MATTERS MOST IN S5·4. An override means the plan does NOT go to
   * `POST /v1/scheduler/plans`, and the endpoints it goes to instead may not
   * carry `payload` at all — the News Desk approve route is `.strict()` and
   * derives the payload server-side from the idea. So the merchant's listing
   * body, their offer window, their coupon and their button would be dropped in
   * silence and the RAW IDEA TEXT published to their public Maps and Search
   * listing. A post they did not write, on the page their customers read.
   *
   * ⚠️DEFAULTED OFF RATHER THAN LEFT TO EACH CALLER TO REMEMBER. Relying on
   * every override surface to pass `hideListingOption` is exactly the kind of
   * rule that holds until somebody adds the next one. A surface whose endpoint
   * genuinely honours the payload can opt back in explicitly.
   */
  const offerListing = shouldOfferListing({
    available: listingTarget.available,
    hidden: hideListingOption,
    hasCommitOverride: Boolean(commit),
    // ★THE CALLER MAY ALREADY BE SCHEDULING TO THE LISTING — the repurpose
    // sheet does, now that the recommender offers the channel. See the note on
    // shouldOfferListing: a second entry for the same channel collides on the
    // idempotency key and leaves an orphaned plan behind.
    alreadyTargeted: channels.some((c) => c.channel === LISTING_CHANNEL),
  });
  const [listingOn, setListingOn] = useState(false);
  // Which listing the post is for. Only a real choice when the connection manages several.
  const [listingLocation, setListingLocation] = useState<string | null>(null);
  // ⚠️"ACTIVE" AND "SENDABLE" ARE DIFFERENT. The merchant has turned it on and
  // could send it (active) even while the draft still has problems — which is
  // when the badge and the count should already include it and the button
  // should be disabled, rather than the panel appearing to switch itself off.
  const listingActive = offerListing && listingTarget.locationPicked && listingOn;
  // ★★WHAT THE COMMIT ACTUALLY SENDS, and the plan caps below read THIS rather
  // than `channels.length`. The server counts the bundle it receives, so a
  // Free-tier merchant with one social channel and the listing on was walked
  // into a 402 by a button that looked enabled, and a Starter merchant on a cap
  // of three by their fourth target.
  const targetCount = channels.length + (listingActive ? 1 : 0);
  // ★SEEDED FROM THE FIRST CHANNEL'S TEXT, then owned separately. Retyping the
  // promotion is the fastest way to make this feature unused; but a listing
  // post is read by someone deciding where to go now, so editing it here must
  // not touch what goes to the social channels.
  const [listingDraft, setListingDraft] = useState<ListingDraft>(() =>
    emptyListingDraft(channels[0]?.payload.text ?? ""),
  );
  // SSR-safe timezone init: start with UTC (or caller's explicit choice),
  // then hydrate to the user's real tz after mount. Avoids the hydration
  // mismatch where the server renders "UTC" and the client renders
  // "Asia/Kolkata".
  // TZONE (A1-6): the zone is the BUSINESS's (the one Create and the calendar are on), never the browser's
  // ★SEEDED ONCE (useSeededZone): the business's zone when it is first known, never again, and the person's pick always wins. Until a zone is known nothing can be scheduled.
  const zoneState = useBusinessZoneState();
  const seeded = useSeededZone(initialTimezone, zoneState.zone);
  const timezone = seeded.zone;
  const zoneKnown = seeded.known;
  const [strategy, setStrategy] = useState<StaggerStrategy>("smart");
  const [autoApprove, setAutoApprove] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Entitlements gate — pull the scheduler-shaped slice once on
  // mount. Two separate concerns:
  //
  //   - DISPLAY: show / hide affordances and callouts. Default-
  //     restrictive while loading (don't flash locked banners before
  //     we know the user's tier).
  //   - AUTHORIZATION: what goes into the request body. ALWAYS reads
  //     from entitlements, never from props. The `canAutoApprove`
  //     override only forces the checkbox VISIBLE in staging /
  //     preview surfaces; the server is the source of truth.
  const { data: entitlements, isLoading: entitlementsLoading } =
    useSchedulerEntitlements();
  const autoApproveAuthorized =
    entitlements?.schedulerFeatures.autoApprove ?? false;
  const autoApproveVisible =
    canAutoApprove === true || (canAutoApprove !== false && autoApproveAuthorized);
  const bundleCap = entitlements?.schedulerLimits.maxScheduleBundleSize;
  const bundleExceedsCap = bundleCap !== undefined && targetCount > bundleCap;
  // Multi-channel users mounted before entitlements arrive: hide
  // the locked banner until we know — otherwise entitled users flash a
  // locked callout on every load.
  const bundlesLocked =
    !entitlementsLoading &&
    targetCount > 1 &&
    entitlements?.schedulerFeatures.bundles === false;
  const queueCap = entitlements?.schedulerLimits.maxScheduledItems;
  // Double-submit ref guard — protects against React batching delays
  // letting two Enter keypresses fire the submit handler before the
  // disabled state propagates.
  const submittingRef = useRef(false);

  // Debounced preview — fires on every anchor / strategy / channels[]
  // change.
  const previewInput = useMemo(
    () => ({
      canonicalScheduledAtUtc: anchor.toISOString(),
      timezone,
      staggerStrategy: strategy,
      // ★★THE LISTING IS A TARGET IN THE PREVIEW TOO. Left out, the confirm
      // card never says when the listing post publishes — and in the
      // listing-ONLY case this composer explicitly supports, the channel list
      // was empty, the preview never ran and the card rendered nothing at all:
      // no time, no conflict warning, on the one destination a merchant most
      // wants confirmed.
      channels: [
        ...channels.map((c) => ({
          channel: c.channel,
          preferredLocalTime: c.preferredLocalTime,
        })),
        ...(listingActive ? [{ channel: LISTING_CHANNEL }] : []),
      ],
    }),
    [anchor, timezone, strategy, channels, listingActive],
  );
  const { preview, loading, error } = useSchedulePreview(previewInput);
  // The business's own best time on each selected channel (or the channel's typical one), said under each channel's resolved time.
  const bestTimes = useBestTimes(channels.map((c) => c.channel));

  // ★THE LISTING RIDES ALONG, IT DOES NOT REPLACE. A merchant can also
  // schedule to the listing ALONE — the panel is the only target then, and the
  // "pick at least one channel" guard below has to account for that.
  //
  // ★THE ENTRY, NOT A BOOLEAN, so what the commit sends is decided in one
  // tested place rather than assembled inline where nothing can see it.
  // `listingPlanTarget` returns null unless the panel is offered, a location
  // is picked, the merchant turned it on AND the draft is clean.
  const listingTargetEntry = listingPlanTarget({
    offered: offerListing,
    locationPicked: listingTarget.locationPicked,
    enabled: listingOn,
    draft: listingDraft,
    locations: listingTarget.locations,
    chosenLocation: listingLocation,
  });
  // ⚠️"ACTIVE" AND "SENDABLE" ARE DIFFERENT. The merchant has turned it on and
  // could send it (active) even while the draft still has problems — which is
  // when the badge and the count should already include it and the button
  // should be disabled, rather than the panel appearing to switch itself off.
  const listingBlockers = listingActive ? listingProblems(listingDraft) : [];
  // With several listings the post needs one chosen: the button says so instead of looking sendable.
  const listingLocationMissing =
    listingActive && resolveListingLocation(listingTarget.locations, listingLocation) === null;

  const submit = async () => {
    if (channels.length === 0 && !listingActive) {
      toast.error("Pick at least one channel before scheduling.");
      return;
    }
    if (listingActive && resolveListingLocation(listingTarget.locations, listingLocation) === null) {
      toast.error("Choose which listing this post is for.");
      return;
    }
    if (listingBlockers.length > 0) {
      // ⚠️THE API REFUSES THESE TOO, AND ITS REFUSAL IS TERMINAL — the item ends
      // at `failed` tomorrow with no way to correct it in place. Stopping here
      // is the difference between a fixable form and a dead row.
      toast.error(listingBlockers[0]!.message);
      return;
    }
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const body: CommitPlanRequest = {
        ...(title ? { title } : {}),
        source,
        channels: [
          ...channels.map((c) => ({
            channel: c.channel,
            ...(c.connectionId ? { connectionId: c.connectionId } : {}),
            ...(c.preferredLocalTime
              ? { preferredLocalTime: c.preferredLocalTime }
              : {}),
            ...(c.publishViaReminder !== undefined
              ? { publishViaReminder: c.publishViaReminder }
              : {}),
            payload: c.payload,
          })),
          ...(listingTargetEntry ? [listingTargetEntry] : []),
        ],
        staggerStrategy: strategy,
        canonicalScheduledAtUtc: anchor.toISOString(),
        timezone,
        // Authorization gate — ALWAYS read from entitlements, never
        // from the canAutoApprove display override. A staging caller
        // setting canAutoApprove={true} must not be able to bypass
        // the server's plan check.
        ...(autoApproveAuthorized && autoApprove ? { autoApprove: true } : {}),
      };
      const result = await (commit ?? scheduler.commitPlan)(body);
      toast.success(
        `Scheduled across ${result.scheduledItemIds.length} channel${
          result.scheduledItemIds.length === 1 ? "" : "s"
        }.`,
      );
      onScheduled?.(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Scheduling failed.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  // Cmd+Enter / Ctrl+Enter to schedule — power-user shortcut.
  // Scoped to keydown events INSIDE the composer's root (via the
  // wrapper div's onKeyDown below) so it doesn't fire from unrelated
  // modals or sibling composers. Global window listener was scope-
  // leaking across multiple mounted composers.

  return (
    <div
      className={cn("flex flex-col gap-4", className)}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          void submit();
        }
      }}
    >
      {/* Channel targets — read-only badges */}
      <div>
        <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
          Publishing to {targetCount} channel
          {targetCount === 1 ? "" : "s"}
        </Label>
        <div className="flex flex-wrap gap-1.5">
          {/* ★THE LISTING GETS A BADGE LIKE ANY OTHER TARGET once it is on.
              Leaving it out of this row would mean the one destination a
              merchant most wants to be sure about is the one the summary does
              not mention. */}
          {listingActive && (
            <div className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs">
              <ChannelIconCompact channel={LISTING_CHANNEL} size={14} />
              <span className="font-medium">{channelDisplayName(LISTING_CHANNEL)}</span>
            </div>
          )}
          {channels.map((c) => (
            <div
              key={c.channel}
              className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs"
            >
              <ChannelIconCompact channel={c.channel} size={14} />
              <span className="font-medium">{channelDisplayName(c.channel)}</span>
              {c.publishViaReminder && (
                <span className="rounded-full bg-muted px-1.5 text-micro uppercase tracking-wide text-muted-foreground">
                  Reminder
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {offerListing && (
        <LocalPostOptions
          enabled={listingOn}
          onEnabledChange={setListingOn}
          draft={listingDraft}
          onDraftChange={setListingDraft}
          locationMissing={!listingTarget.locationPicked}
          locations={listingTarget.locations}
          chosenLocation={listingLocation}
          onChosenLocationChange={setListingLocation}
        />
      )}

      <ScheduleTimePicker
        value={anchor}
        timezone={timezone}
        onChange={({ date, timezone: tz }) => {
          setAnchor(date);
          seeded.pick(tz);
        }}
      />

      <div>
        <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">
          Stagger strategy
        </Label>
        <StaggerStrategyChooser value={strategy} onChange={setStrategy} />
      </div>

      {!zoneKnown && <ZoneGateNote zone={zoneState} />}
      <TimezoneBanner timezone={timezone} storageKey="composer-tz-banner" />

      <ScheduleConfirmCard
        timezone={timezone}
        preview={preview}
        loading={loading}
        error={error}
        bestTimes={bestTimes}
      />

      <ScheduleConflictWarning preview={preview} />

      {/* Bundle-gate callout — appears when the caller's channel
          count exceeds the user's plan tier. The server will 402 if
          they try to schedule, so we surface the hint before submit.
          Suppressed while entitlements is loading so entitled users
          don't flash a locked banner. */}
      {bundlesLocked && (
        <UpgradeCallout
          variant="banner"
          message="Multi-channel bundled publishing is not on your plan, so channels are scheduled one at a time."
        />
      )}
      {bundleExceedsCap && (
        <UpgradeCallout
          variant="banner"
          message={`Your plan caps bundle publishing at ${bundleCap} channel${
            bundleCap === 1 ? "" : "s"
          } per plan — upgrade to bundle ${targetCount} together.`}
        />
      )}

      {/* Plan queue cap — informational only. The live "X of Y"
          count belongs on the calendar page, not the composer
          (composer doesn't have list-items query state). */}
      {queueCap !== undefined && !entitlementsLoading && (
        <div className="text-micro text-muted-foreground">
          {`Your plan caps active scheduled items at ${queueCap}. `}
          See your{" "}
          <Link href="/dashboard/calendar" className="underline-offset-2 hover:underline">
            calendar
          </Link>{" "}
          for the current count.
        </div>
      )}

      {/* Auto-approve — checkbox visible when entitlements unlock it
          OR when the explicit override forces it visible. The
          request body still respects entitlements (authorization is
          decoupled from display). */}
      {autoApproveVisible && (
        <div className="flex items-start gap-2 rounded-md border bg-muted/30 p-3">
          <Checkbox
            id="auto-approve"
            checked={autoApprove}
            onCheckedChange={(v) => setAutoApprove(v === true)}
            className="mt-0.5"
          />
          <Label
            htmlFor="auto-approve"
            className="flex flex-col gap-0.5 text-xs"
          >
            <span className="flex items-center gap-1 text-sm font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" /> Auto-approve
            </span>
            <span className="text-muted-foreground">
              Skip the manual approval queue. Items fire at their scheduled
              time without further review.
            </span>
          </Label>
        </div>
      )}
      {/* Upgrade teaser: only on loaded entitlements that say auto-approve
          is not included, never beside a forced-visible checkbox, and in
          words that name no plan (see auto-approve-callout.ts). */}
      {showAutoApproveCallout(entitlements, canAutoApprove) && <UpgradeCallout message={AUTO_APPROVE_CALLOUT} />}

      <Button
        onClick={submit}
        // Disable rules:
        //  - submitting / loading-preview (UX)
        //  - nothing targeted at all (no-op) — the LISTING counts as a target,
        //    so a merchant posting only to their Google listing can still
        //    schedule; without that this button stayed dead for the one case
        //    S5·4 exists to serve.
        //  - a listing draft with problems the api would refuse TERMINALLY:
        //    better a disabled button with the reason under the field than a
        //    scheduled row that ends at `failed` tomorrow.
        //  - bundleExceedsCap or bundlesLocked (server would 402)
        //    — we read the same entitlements the server checks; no
        //    sense letting the user hit submit on a known-bad config.
        disabled={
          !zoneKnown ||
          submitting ||
          (channels.length === 0 && !listingActive) ||
          listingBlockers.length > 0 ||
          listingLocationMissing ||
          loading ||
          bundleExceedsCap ||
          bundlesLocked
        }
        className="w-full gap-2"
        size="lg"
      >
        <CalendarPlus className="h-4 w-4" />
        {submitting ? "Scheduling…" : (submitLabel ?? "Schedule")}
      </Button>
    </div>
  );
}
