import { ApiError } from "@/lib/api";
import { channelName } from "@/lib/channel-catalogue";
import { teamTimeZone } from "../team-time-zone";
import { scheduler } from "./client";
import type { KeyKeeper } from "./idempotency-key";
import type { CommitPlanRequest, ScheduledItemDto } from "./types";

/**
 * Publish now, shared by Calendar's Meta composer and Content > Create.
 *
 * It is the scheduler's own path, never a second publisher: a post is committed for this minute (`commitPlan`), then each of its items
 * is sent with `publishItemNow`, which runs the cron's publish path (approval, leases, attempts, retries) on the api. This file only
 * decides what to SAY about an item and which items may be pressed again.
 *
 * One item per post and channel. Once the plan exists the post is on the calendar, so a retry re-sends the items that were not
 * confirmed and never commits again.
 *
 * WHAT IS SAID MUST BE TRUE. "Nothing was sent" is said only when the api REFUSED (a 4xx) or the item was read back untouched. After a
 * network error or a 5xx the call may have run, so the item is read back and its real status is reported; when it cannot be read the
 * words are "could not confirm". Pressing again is safe either way: a commit repeats under the same Idempotency-Key, and publish-now
 * refuses an item that already went out.
 */

/** Where an item stands after a send. Only `unsent` may be pressed again from the composer. */
export type NowState =
  /** published, and the api (or the item read back) said so */
  | "published"
  /** the provider said no, or the api refused for good: it is on the calendar, the scheduler owns it now */
  | "failed"
  /** a transient error or a busy item: the scheduler will try again on its own */
  | "queued"
  /** the plan is waiting for someone to approve it */
  | "waiting"
  /** not confirmed sent (a network error or a server error, or untouched): safe to press again */
  | "unsent";

export interface NowEntry {
  itemId: string;
  /** The scheduler's channel key. */
  channel: string;
  /** "Facebook", "Instagram", "LinkedIn". */
  label: string;
  state: NowState;
  /** Why, in plain words, for every state but published. */
  message?: string;
  /** The fix is on Connected accounts. */
  reconnect?: boolean;
}

export interface NowPlan {
  planId: string;
  entries: NowEntry[];
}

/** How long and how often an item that is still being sent is read back. Tests set `delayMs` to 0. */
export const settlePolling = { delayMs: 3000, tries: 8 };

const stripStop = (s: string) => s.trim().replace(/[.\s]+$/, "");

/**
 * The api answered and said no: nothing was created or sent by that call. A network error or a 5xx proves nothing, and neither does
 * IDEMPOTENCY_IN_PROGRESS: the first press of this same post is still being written.
 */
export function isRefusal(err: unknown): boolean {
  return err instanceof ApiError && err.status >= 400 && err.status < 500 && err.code !== "IDEMPOTENCY_IN_PROGRESS";
}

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

type Settled = Pick<NowEntry, "state" | "message">;

/** The real status of an item read back from the scheduler, as an entry state. `untouched` = never attempted (queued, no attempts). */
export function describeItem(label: string, item: Pick<ScheduledItemDto, "status" | "attempts" | "attemptsCount">): Settled | { untouched: true } {
  const reason = item.attempts?.at(-1)?.errorMessage;
  switch (item.status) {
    case "published":
      return { state: "published" };
    case "failed":
      return { state: "failed", message: (reason ? `${label} said: ${stripStop(reason)}. ` : `${label} did not take the post. `) + "You can see it on the calendar." };
    case "cancelled":
    case "skipped":
      return { state: "failed", message: `This post was ${item.status} on ${label}. You can see it on the calendar.` };
    case "needs_action":
      return { state: "failed", message: `${label} paused this post and it needs a look. Open the calendar to fix it.` };
    case "awaiting_retry":
      return { state: "queued", message: `${reason ? `${label} said: ${stripStop(reason)}. ` : ""}We will try again shortly; you can follow it on the calendar.` };
    case "in_flight":
      return { state: "queued", message: `${label} is being sent now. You can follow it on the calendar.` };
    default:
      return item.attemptsCount > 0 ? { state: "queued", message: `${label} is queued to be sent. You can follow it on the calendar.` } : { untouched: true };
  }
}

async function readItem(planId: string, itemId: string): Promise<ScheduledItemDto | undefined> {
  try {
    const { items } = await scheduler.listItems({ planId, limit: 20 });
    return items.find((i) => i._id === itemId);
  } catch {
    return undefined;
  }
}

/** What a failed publish-now means. Reads the item back where the answer depends on it. */
async function describeFailure(planId: string, entry: NowEntry, err: unknown): Promise<Settled & { reconnect?: boolean }> {
  const { label } = entry;
  if (err instanceof ApiError && err.code === "PUBLISH_PERMISSION_MISSING") {
    return { state: "failed", message: `${err.message} The post is on your calendar.`, reconnect: true };
  }
  if (err instanceof ApiError && err.code === "PLAN_NOT_APPROVED") {
    return { state: "waiting", message: `${label} is waiting for someone to approve it. It goes out as soon as it is approved.` };
  }
  if (err instanceof ApiError && (err.code === "ITEM_AWAITING_RETRY" || err.code === "ITEM_IN_FLIGHT")) {
    return { state: "queued", message: `${label} is already being sent. You can follow it on the calendar.` };
  }
  // ITEM_TERMINAL is the api saying the item already finished (the scheduler, or a reply that was lost, got there first): its real status is the answer.
  const terminal = err instanceof ApiError && err.code === "ITEM_TERMINAL";
  if (terminal || !isRefusal(err)) {
    const item = await readItem(planId, entry.itemId);
    if (item) {
      const d = describeItem(label, item);
      if (!("untouched" in d)) return d;
      // read back and never attempted: the call did not run, so nothing was sent
      return { state: "unsent", message: `Nothing was sent to ${label}. Press Try again.` };
    }
    return {
      state: "unsent",
      message: terminal
        ? `${label} says this post already finished, but we could not read how. Open the calendar to see it.`
        : `We could not confirm whether ${label} took the post. Open the calendar to check, or press Try again: it will not be sent twice.`,
    };
  }
  const e = err as ApiError;
  return { state: "failed", message: `${stripStop(e.message)}. It is on your calendar.` };
}

/**
 * Send one item now and say how it went. Never throws: a refusal becomes the entry's state. After a 200 the row is read back, because
 * a 200 does not mean published (the server ran a real attempt and reports how it went).
 */
export async function sendNow(planId: string, entry: NowEntry): Promise<NowEntry> {
  const published = (): NowEntry => ({ itemId: entry.itemId, channel: entry.channel, label: entry.label, state: "published" });
  try {
    const result = await scheduler.publishItemNow(entry.itemId);
    const item = result.published ? undefined : await readItem(planId, entry.itemId);
    const d = describeAttempt(entry.label, result, item);
    return d.state === "published" ? published() : { ...entry, ...d };
  } catch (err) {
    const d = await describeFailure(planId, entry, err);
    if (d.state === "published") return published();
    const { reconnect: _old, ...base } = entry;
    void _old;
    return { ...base, ...d };
  }
}

/** The commit body for "now": this minute. Built once per post and reused on a retry, so the time never moves. */
export function nowBody(args: { title?: string | undefined; source: CommitPlanRequest["source"]; channels: CommitPlanRequest["channels"]; /** The zone of the caller's own team clock; the business zone held by the open page (never the browser's) when the page has none. */ timezone?: string | undefined }): CommitPlanRequest {
  return {
    ...(args.title ? { title: args.title } : {}),
    source: args.source,
    channels: args.channels,
    staggerStrategy: "synchronized",
    canonicalScheduledAtUtc: new Date().toISOString(),
    timezone: args.timezone ?? teamTimeZone(),
  };
}

/** Commit the post for this minute (under the keeper's key) and name each item by its channel. Throws what the api refused with. */
export async function commitNow(args: { fingerprint: string; keeper: KeyKeeper; title?: string | undefined; source: CommitPlanRequest["source"]; channels: CommitPlanRequest["channels"]; timezone?: string | undefined }): Promise<NowPlan> {
  const { key, body } = args.keeper.claim(args.fingerprint, () => nowBody(args));
  const plan = await scheduler.commitPlan(body, { idempotencyKey: key });
  // known: the next post is a new post
  args.keeper.clear();
  // The plan now exists, so a failed read here must not lose it: the channel then comes from what was sent.
  const { items } = await scheduler.listItems({ planId: plan.planId, limit: 20 }).catch(() => ({ items: [] as ScheduledItemDto[] }));
  const byId = new Map(items.map((i) => [i._id, i] as const));
  const entries: NowEntry[] = plan.scheduledItemIds.map((itemId, n) => {
    const channel = byId.get(itemId)?.channel ?? plan.resolvedTimes[n]?.channel ?? body.channels[n]?.channel ?? "";
    return { itemId, channel, label: nowLabel(channel), state: "unsent" };
  });
  return { planId: plan.planId, entries };
}

/** Send every entry that is not confirmed yet, in parallel, and return all entries (those already settled are untouched). */
export async function sendAllNow(plan: NowPlan): Promise<NowPlan> {
  const entries = await Promise.all(plan.entries.map((e) => (e.state === "unsent" ? sendNow(plan.planId, e) : Promise.resolve(e))));
  return { planId: plan.planId, entries };
}

/** Read back the entries still "queued" (being sent, or waiting to retry) and update the ones that settled. Never changes any other entry. */
export async function refreshQueued(plan: NowPlan): Promise<NowPlan> {
  if (!plan.entries.some((e) => e.state === "queued")) return plan;
  let items: ScheduledItemDto[];
  try {
    items = (await scheduler.listItems({ planId: plan.planId, limit: 20 })).items;
  } catch {
    return plan;
  }
  return {
    planId: plan.planId,
    entries: plan.entries.map((e) => {
      if (e.state !== "queued") return e;
      const item = items.find((i) => i._id === e.itemId);
      if (!item) return e;
      const d = describeItem(e.label, item);
      if ("untouched" in d) return e;
      if (d.state === "published") return { itemId: e.itemId, channel: e.channel, label: e.label, state: "published" };
      return { ...e, ...d };
    }),
  };
}
