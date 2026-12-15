import { ApiError } from "@/lib/api";
import { channelName } from "@/lib/channel-catalogue";
import { detectTimezone } from "./format";
import { scheduler } from "./client";
import type { CommitPlanRequest, ScheduledItemDto } from "./types";

/**
 * Publish now, shared by Calendar's Meta composer and Content > Create.
 *
 * It is the scheduler's own path, never a second publisher: a post is committed for this minute (`commitPlan`), then each of its items
 * is sent with `publishItemNow`, which runs the cron's publish path (approval, leases, attempts, retries) on the api. This file only
 * decides what to SAY about an item and which items may be pressed again.
 *
 * One item per post and channel. Once the plan exists the post is on the calendar, so a retry re-sends the items that never reached
 * the api and never commits again.
 */

/** Where an item stands after a send. Only `unsent` may be pressed again from the composer. */
export type NowState =
  /** published, and the api said so */
  | "published"
  /** the provider said no, or the api refused for good: it is on the calendar, the scheduler owns it now */
  | "failed"
  /** a transient error or a busy item: the scheduler will try again on its own */
  | "queued"
  /** the plan is waiting for someone to approve it */
  | "waiting"
  /** the send never reached the api (a network error): safe to press again */
  | "unsent";

export interface NowEntry {
  itemId: string;
  /** The scheduler's channel key. */
  channel: string;
  /** "Facebook", "Instagram", "LinkedIn". */
  label: string;
  state: NowState;
  /** Why, in plain words, for every state but published and unsent. */
  message?: string;
  /** The fix is on Connected accounts. */
  reconnect?: boolean;
}

export interface NowPlan {
  planId: string;
  entries: NowEntry[];
}

const stripStop = (s: string) => s.trim().replace(/[.\s]+$/, "");

/** The scheduler key as a merchant says it ("linkedin_org" is LinkedIn). */
export function nowLabel(channel: string): string {
  return channel.startsWith("linkedin") ? "LinkedIn" : channelName(channel);
}

/** What the api's publish-now answer means for one item, as words. `item` is its row after the attempt, when it could be read. */
export function describeAttempt(
  label: string,
  result: { published: boolean; outcome: string },
  item: Pick<ScheduledItemDto, "attempts"> | undefined,
): { state: "published" } | { state: "failed" | "queued"; message: string } {
  if (result.published) return { state: "published" };
  const reason = item?.attempts?.at(-1)?.errorMessage;
  const willRetry = result.outcome === "transient_error" || result.outcome === "rate_limited";
  const message =
    (reason ? `${label} said: ${stripStop(reason)}. ` : `${label} did not take the post. `) +
    (willRetry ? "We will try again shortly; you can follow it on the calendar." : "You can see it on the calendar.");
  return { state: willRetry ? "queued" : "failed", message };
}

/** What a refusal from publish-now means. A 409 is the api saying the item cannot be sent again from here; anything else never reached it. */
export function describeRefusal(label: string, err: unknown): Pick<NowEntry, "state" | "message" | "reconnect"> {
  if (err instanceof ApiError && err.code === "PUBLISH_PERMISSION_MISSING") {
    return { state: "failed", message: `${err.message} The post is on your calendar.`, reconnect: true };
  }
  if (err instanceof ApiError && err.code === "PLAN_NOT_APPROVED") {
    return { state: "waiting", message: `${label} is waiting for someone to approve it. It goes out as soon as it is approved.` };
  }
  if (err instanceof ApiError && (err.code === "ITEM_AWAITING_RETRY" || err.code === "ITEM_IN_FLIGHT")) {
    return { state: "queued", message: `${label} is already being sent. You can follow it on the calendar.` };
  }
  if (err instanceof ApiError && err.status === 409) {
    return { state: "failed", message: `${err.message} It is on your calendar.` };
  }
  const raw = err instanceof Error ? stripStop(err.message) : "";
  return { state: "unsent", message: `${raw || "The request did not go through"}. Nothing was sent to ${label}; try again.` };
}

/**
 * Send one item now and say how it went. Never throws: a refusal becomes the entry's state. After a 200 the row is read back, because
 * a 200 does not mean published (the server ran a real attempt and reports how it went).
 */
export async function sendNow(planId: string, entry: NowEntry): Promise<NowEntry> {
  try {
    const result = await scheduler.publishItemNow(entry.itemId);
    const item = result.published
      ? undefined
      : (await scheduler.listItems({ planId, limit: 20 }).catch(() => ({ items: [] as ScheduledItemDto[] }))).items.find((i) => i._id === entry.itemId);
    const d = describeAttempt(entry.label, result, item);
    if (d.state === "published") return { itemId: entry.itemId, channel: entry.channel, label: entry.label, state: "published" };
    return { ...entry, ...d };
  } catch (err) {
    return { ...entry, ...describeRefusal(entry.label, err) };
  }
}

/** Commit the post for this minute and name each item by its channel. Throws what the api refused with (nothing was created then). */
export async function commitNow(args: { title?: string | undefined; source: CommitPlanRequest["source"]; channels: CommitPlanRequest["channels"] }): Promise<NowPlan> {
  const plan = await scheduler.commitPlan({
    ...(args.title ? { title: args.title } : {}),
    source: args.source,
    channels: args.channels,
    staggerStrategy: "synchronized",
    canonicalScheduledAtUtc: new Date().toISOString(),
    timezone: detectTimezone(),
  });
  // The plan now exists, so a failed read here must not lose it: the channel then comes from what was sent.
  const { items } = await scheduler.listItems({ planId: plan.planId, limit: 20 }).catch(() => ({ items: [] as ScheduledItemDto[] }));
  const byId = new Map(items.map((i) => [i._id, i] as const));
  const entries: NowEntry[] = plan.scheduledItemIds.map((itemId, n) => {
    const channel = byId.get(itemId)?.channel ?? plan.resolvedTimes[n]?.channel ?? args.channels[n]?.channel ?? "";
    return { itemId, channel, label: nowLabel(channel), state: "unsent" };
  });
  return { planId: plan.planId, entries };
}

/** Send every entry that has not reached the api yet, in parallel, and return all entries (those already settled are untouched). */
export async function sendAllNow(plan: NowPlan): Promise<NowPlan> {
  const entries = await Promise.all(plan.entries.map((e) => (e.state === "unsent" ? sendNow(plan.planId, e) : Promise.resolve(e))));
  return { planId: plan.planId, entries };
}
