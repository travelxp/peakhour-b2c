"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { needsOkApi, needsOkKeys, type NeedsOkRow, type RemoveReason } from "@/hooks/use-needs-ok";
import { dropRow, errorCode, errorWords, goesOutLine, patchChannel, patchRow, whenLabel, type QueuePages } from "@/lib/content-needs-ok";

/** A message at the foot of the page. `undo` runs when the person presses Undo; it answers with words when it could not. */
export interface PageToast {
  id: number;
  message: string;
  tone?: "ok" | "error";
  undo?: () => Promise<string | null>;
  link?: { label: string; href: string };
}

type Ref = Pick<NeedsOkRow, "kind" | "id">;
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

  const changeChannel = useCallback(async (row: NeedsOkRow, channel: string, change: { at?: string; chosen?: boolean }): Promise<string | null> => {
    const before = read();
    write(patchRow(before, patchChannel(row, channel, change)));
    try {
      const fresh = await needsOkApi.patchChannel(row, channel, change);
      write(patchRow(read(), fresh));
      if (change.at !== undefined) {
        const name = row.channels.find((c) => c.channel === channel)?.name ?? channel;
        notify(newToast({ message: `${name} time changed to ${whenLabel(change.at, zone)}. It still needs your OK.` }));
        void qc.invalidateQueries({ queryKey: needsOkKeys.queue }); // a new time can move the row in the order
      }
      return null;
    } catch (e) {
      write(before);
      return fail(e);
    }
  }, [read, write, qc, notify, zone, fail]);

  const approve = useCallback(async (row: NeedsOkRow, channels: Array<{ channel: string; at: string }>): Promise<string | null> => {
    try {
      const done = await needsOkApi.approve(row, channels);
      write(dropRow(read(), row, "scheduled", done.scheduled.length || channels.length));
      const n = done.scheduled.length || channels.length;
      notify(newToast({ message: `${n} post${n === 1 ? "" : "s"} scheduled. ${n === 1 ? "It is" : "They are"} on Calendar now.`, undo: undoWith(() => needsOkApi.undoApprove(row)) }));
      settle();
      return null;
    } catch (e) {
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail]);

  const snooze = useCallback(async (row: NeedsOkRow): Promise<string | null> => {
    const before = read();
    write(dropRow(before, row, "snoozed"));
    try {
      const r = await needsOkApi.snooze(row);
      const goes = goesOutLine(row, zone);
      notify(newToast({ message: `Hidden until ${whenLabel(r.snoozedUntil, zone)}. ${row.goesOutAt && !row.timePassed ? `It still goes out ${goes} if you approve it.` : ""}`.trim(), undo: undoWith(() => needsOkApi.unsnooze(row)) }));
      settle();
      return null;
    } catch (e) {
      write(before);
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail, zone]);

  const toDrafts = useCallback(async (row: NeedsOkRow): Promise<string | null> => {
    const before = read();
    write(dropRow(before, row, "drafts"));
    try {
      const r = await needsOkApi.toDrafts(row);
      notify(newToast({ message: "Moved to your drafts in Create. Nothing is scheduled.", link: r.href ? { label: "Open in Create", href: r.href } : undefined, undo: undoWith(() => needsOkApi.fromDrafts(row)) }));
      settle();
      return null;
    } catch (e) {
      write(before);
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail]);

  const remove = useCallback(async (row: NeedsOkRow, reason?: RemoveReason): Promise<string | null> => {
    const before = read();
    write(dropRow(before, row, "removed"));
    try {
      await needsOkApi.remove(row, reason);
      notify(newToast({ message: reason ? "Removed. Peakhour will use your answer for the next posts." : "Removed. For 30 days you can bring it back from Removed, at the bottom of this page.", undo: undoWith(() => needsOkApi.restore(row)) }));
      settle();
      return null;
    } catch (e) {
      write(before);
      return fail(e);
    }
  }, [read, write, notify, undoWith, settle, fail]);

  const sendBack = useCallback(async (row: NeedsOkRow, note: string): Promise<string | null> => {
    const before = read();
    write(dropRow(before, row));
    try {
      await needsOkApi.sendBack(row, note);
      notify(newToast({ message: row.madeBy.sentByName ? `Sent back to ${row.madeBy.sentByName} with your note.` : "Sent back with your note." }));
      settle();
      return null;
    } catch (e) {
      write(before);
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
