"use client";

import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { needsOkApi, needsOkKeys, type NeedsOkChannel, type NeedsOkRow, type RemoveReason } from "@/hooks/use-needs-ok";
import { homeSummaryKey } from "@/hooks/use-home-summary";
import { approvedMessage, calendarPostHref, dropRow, errorCode, errorWords, goesOutLine, patchChannel, patchRow, restoreChannel, rowKey, undoWindowOpen, whenLabel, type QueuePages } from "@/lib/content-needs-ok";

/** A message at the foot of the page. `undo` runs when the person presses Undo; it answers with words when it could not. */
export interface PageToast {
  id: number;
  message: string;
  tone?: "ok" | "error";
  undo?: () => Promise<string | null>;
  link?: { label: string; href: string };
}

type Ref = Pick<NeedsOkRow, "kind" | "id">;

/** The row as the cache holds it now (it may carry edits newer than the one the caller was given). */
const currentRow = (data: QueuePages | undefined, row: NeedsOkRow): NeedsOkRow => data?.pages.flatMap((p) => p.items).find((r) => rowKey(r) === rowKey(row)) ?? row;
let seq = 0;
export const newToast = (t: Omit<PageToast, "id">): PageToast => ({ id: ++seq, ...t });

/**
 * Every decision the page can make, each one: change the cached list at once, call the api, put the list back if it refused, and say what happened
 * (with Undo where the contract has one). Each returns the words of a refusal, or null when it worked, so the detail can show it beside the control.
 * Prices: none of these costs Peaks.
 */
export function useNeedsOkActions(zone: string, notify: (t: PageToast) => void) {
  const qc = useQueryClient();
  const read = useCallback(() => qc.getQueryData<QueuePages>(needsOkKeys.queue), [qc]);
  const write = useCallback((d: QueuePages | undefined) => qc.setQueryData(needsOkKeys.queue, d), [qc]);
  // a decision moves counts on Home, the header and the sidebar badge as well
  const settle = useCallback(() => {
    void qc.invalidateQueries({ queryKey: needsOkKeys.queue });
    void qc.invalidateQueries({ queryKey: needsOkKeys.removed });
    void qc.invalidateQueries({ queryKey: ["needs-you"] });
    // other screens that show the same rows: Plan (after a news approval), the reuse-set page, Calendar and Home
    for (const key of [["pipeline-ideas"], ["repurposed-batch"], ["scheduler:items"], ["linkedin-scheduled-items"], homeSummaryKey]) void qc.invalidateQueries({ queryKey: key });
  }, [qc]);
  const fail = useCallback((e: unknown): string => {
    const w = errorWords(e, zone);
    // someone else got there first: what is listed is stale, so refresh it
    if (["ALREADY_DECIDED", "NOT_PENDING"].includes(errorCode(e) ?? "")) settle();
    return w;
  }, [zone, settle]);
  const undoWith = useCallback((run: () => Promise<unknown>) => async (): Promise<string | null> => {
    try {
      await run();
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [settle, fail]);

  // edits to one row go to the api one after another, so a late answer can never overwrite a newer edit
  const chains = useRef(new Map<string, { tail: Promise<unknown>; pending: number }>());
  // the last at/chosen the server confirmed for each row and channel: a refused edit goes back to this, never to another edit still waiting to be answered
  const confirmed = useRef(new Map<string, Pick<NeedsOkChannel, "channel" | "at" | "chosen">>());
  const changeChannel = useCallback(async (row: NeedsOkRow, channel: string, change: { at?: string; chosen?: boolean }): Promise<string | null> => {
    const key = rowKey(row);
    // a list read that is still on its way would put the old row back over this edit
    await qc.cancelQueries({ queryKey: needsOkKeys.queue });
    const chain = chains.current.get(key) ?? { tail: Promise.resolve(), pending: 0 };
    chains.current.set(key, chain);
    const snapKey = `${key}|${channel}`;
    // with no edit waiting, the list holds what the server said; while one waits, keep the snapshot taken before it
    if (chain.pending === 0 || !confirmed.current.has(snapKey)) {
      const prior = currentRow(read(), row).channels.find((c) => c.channel === channel) ?? row.channels.find((c) => c.channel === channel);
      if (prior) confirmed.current.set(snapKey, { channel, at: prior.at, chosen: prior.chosen });
    }
    write(patchRow(read(), patchChannel(currentRow(read(), row), channel, change)));
    chain.pending += 1;
    const run = chain.tail.then(async () => {
      await qc.cancelQueries({ queryKey: needsOkKeys.queue });
      return needsOkApi.patchChannel(row, channel, change);
    });
    chain.tail = run.catch(() => undefined);
    try {
      const fresh = await run;
      chain.pending -= 1;
      const sure = fresh.channels.find((c) => c.channel === channel);
      if (sure) confirmed.current.set(snapKey, { channel, at: sure.at, chosen: sure.chosen });
      // while another edit is queued, the server row is already out of date: keep what is shown
      if (chain.pending === 0) write(patchRow(read(), fresh));
      if (change.at !== undefined) {
        const name = row.channels.find((c) => c.channel === channel)?.name ?? channel;
        notify(newToast({ message: `${name} time changed to ${whenLabel(change.at, zone)}. It still needs your OK.` }));
      }
      // once the edits are all answered, read the list again: a new time can move the row in the order, and a Post here change moves the counts
      if (chain.pending === 0) void qc.invalidateQueries({ queryKey: needsOkKeys.queue });
      return null;
    } catch (e) {
      chain.pending -= 1;
      // put back only this channel's fields, to what the server last confirmed; another edit stays as it is
      const prior = confirmed.current.get(snapKey);
      if (prior) write(patchRow(read(), restoreChannel(currentRow(read(), row), prior)));
      return fail(e);
    }
  }, [read, write, qc, notify, zone, fail]);

  const approve = useCallback(async (row: NeedsOkRow, channels: Array<{ channel: string; at: string }>): Promise<string | null> => {
    try {
      const done = await needsOkApi.approve(row, channels);
      const n = done.scheduled.length;
      if (n === 0) {
        // nothing went to Calendar: the row stays, the reasons are the api's own, and there is nothing to undo
        const words = approvedMessage(0, done.notScheduled);
        notify(newToast({ message: words, tone: "error" }));
        settle();
        return words;
      }
      write(dropRow(read(), row, "scheduled", n));
      // Undo only while the api still holds a window: a newsletter approve answers undoUntil = now, so it has none
      const canUndo = undoWindowOpen(done.undoUntil);
      // a channel the api could not schedule is named in its own words (the rest still went to Calendar)
      const calendar = calendarPostHref(done.scheduled, zone);
      notify(newToast({ message: approvedMessage(n, done.notScheduled), ...(calendar ? { link: { label: "Open on Calendar", href: calendar } } : {}), undo: canUndo ? undoWith(() => needsOkApi.undoApprove(row)) : undefined }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail, zone]);

  const snooze = useCallback(async (row: NeedsOkRow): Promise<string | null> => {
    try {
      const r = await needsOkApi.snooze(row);
      write(dropRow(read(), row, "snoozed"));
      const goes = goesOutLine(row, zone);
      notify(newToast({ message: `Hidden until ${whenLabel(r.snoozedUntil, zone)}. ${row.goesOutAt && !row.timePassed ? `It still goes out ${goes} if you approve it.` : ""}`.trim(), undo: undoWith(() => needsOkApi.unsnooze(row)) }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail, zone]);

  const toDrafts = useCallback(async (row: NeedsOkRow): Promise<string | null> => {
    try {
      const r = await needsOkApi.toDrafts(row);
      write(dropRow(read(), row, "drafts"));
      notify(newToast({ message: "Moved to your drafts in Create. Nothing is scheduled.", link: r.href ? { label: "Open in Create", href: r.href } : undefined, undo: undoWith(() => needsOkApi.fromDrafts(row)) }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail]);

  const remove = useCallback(async (row: NeedsOkRow, reason?: RemoveReason): Promise<string | null> => {
    try {
      await needsOkApi.remove(row, reason);
      write(dropRow(read(), row, "removed"));
      notify(newToast({ message: reason ? "Removed. Peakhour will use your answer for the next posts." : "Removed. For 30 days you can bring it back from Removed, at the bottom of this page.", undo: undoWith(() => needsOkApi.restore(row)) }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail]);

  const sendBack = useCallback(async (row: NeedsOkRow, note: string): Promise<string | null> => {
    try {
      await needsOkApi.sendBack(row, note);
      write(dropRow(read(), row));
      notify(newToast({ message: row.madeBy.sentByName ? `Sent back to ${row.madeBy.sentByName} with your note.` : "Sent back with your note." }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, settle, fail]);

  const restore = useCallback(async (ref: Ref & { title: string }): Promise<string | null> => {
    try {
      const r = await needsOkApi.restore(ref);
      notify(newToast({ message: r.state === "draft" ? "Its useful date has passed, so it is in your drafts, marked Past its date." : "It is back on this list.", link: r.state === "draft" && r.href ? { label: "Open in Create", href: r.href } : undefined }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [notify, settle, fail]);

  return { changeChannel, approve, snooze, toDrafts, remove, sendBack, restore };
}
