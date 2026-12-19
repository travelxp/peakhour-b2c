"use client";

import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { needsOkApi, needsOkKeys, type NeedsOkRow, type RemoveReason } from "@/hooks/use-needs-ok";
import { homeSummaryKey } from "@/hooks/use-home-summary";
import { approvedMessage, dropRow, errorCode, errorWords, goesOutLine, patchChannel, patchRow, restoreChannel, rowKey, undoWindowOpen, whenLabel, type QueuePages } from "@/lib/content-needs-ok";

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
  const changeChannel = useCallback(async (row: NeedsOkRow, channel: string, change: { at?: string; chosen?: boolean }): Promise<string | null> => {
    const key = rowKey(row);
    const prior = read()?.pages.flatMap((p) => p.items).find((r) => rowKey(r) === key)?.channels.find((c) => c.channel === channel) ?? row.channels.find((c) => c.channel === channel);
    write(patchRow(read(), patchChannel(currentRow(read(), row), channel, change)));
    const chain = chains.current.get(key) ?? { tail: Promise.resolve(), pending: 0 };
    chains.current.set(key, chain);
    chain.pending += 1;
    const run = chain.tail.then(() => needsOkApi.patchChannel(row, channel, change));
    chain.tail = run.catch(() => undefined);
    try {
      const fresh = await run;
      chain.pending -= 1;
      // while another edit is queued, the server row is already out of date: keep what is shown
      if (chain.pending === 0) write(patchRow(read(), fresh));
      if (change.at !== undefined) {
        const name = row.channels.find((c) => c.channel === channel)?.name ?? channel;
        notify(newToast({ message: `${name} time changed to ${whenLabel(change.at, zone)}. It still needs your OK.` }));
        if (chain.pending === 0) void qc.invalidateQueries({ queryKey: needsOkKeys.queue }); // a new time can move the row in the order
      }
      return null;
    } catch (e) {
      chain.pending -= 1;
      // put back only this channel's fields; another edit stays as it is
      const now = currentRow(read(), row);
      if (prior) write(patchRow(read(), restoreChannel(now, prior)));
      return fail(e);
    }
  }, [read, write, qc, notify, zone, fail]);

  const approve = useCallback(async (row: NeedsOkRow, channels: Array<{ channel: string; at: string }>): Promise<string | null> => {
    try {
      const done = await needsOkApi.approve(row, channels);
      write(dropRow(read(), row, "scheduled", done.scheduled.length || channels.length));
      const n = done.scheduled.length || channels.length;
      // Undo only while the api still holds a window: a newsletter approve answers undoUntil = now, so it has none
      const canUndo = undoWindowOpen(done.undoUntil);
      // a channel the api could not schedule is named in its own words (the rest still went to Calendar)
      notify(newToast({ message: approvedMessage(n, done.notScheduled), undo: canUndo ? undoWith(() => needsOkApi.undoApprove(row)) : undefined }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail]);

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
