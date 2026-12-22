"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChannelLogo } from "@/components/console/channel-logo";
import type { ReadyReply } from "@/lib/api/comments";
import type { CommentRow } from "@/lib/content-comments";
import { replyBlocker } from "@/lib/meta-comments-view";

/**
 * "N replies ready to send": the replies Peakhour filled in from a saved reply set to Ask me first. Each can be edited or unticked; one press sends the ticked ones. A reply whose comment is not
 * loaded on this screen cannot be posted from here (the app wants the post it is under), so it says so and can be taken out.
 */
export function ReadyPanel({ replies, rowOf, onSend, onNotNow, pending }: {
  replies: ReadyReply[];
  rowOf: (r: ReadyReply) => CommentRow | undefined;
  onSend: (picked: Array<{ reply: ReadyReply; row: CommentRow; text: string }>, left: ReadyReply[]) => void;
  onNotNow: () => void;
  pending: boolean;
}) {
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const textOf = (r: ReadyReply) => edits[r.id] ?? r.replyText;
  // the same limits as the reply box: an edit that Instagram or Facebook would refuse is not sent
  const blockerOf = (r: ReadyReply) => (r.channel === "instagram" || r.channel === "facebook" ? replyBlocker(textOf(r), r.channel) : null);
  const emptyOf = (r: ReadyReply) => textOf(r).trim() === "";
  const on = (r: ReadyReply) => (ticked[r.id] ?? !!rowOf(r)) && !blockerOf(r) && !emptyOf(r);
  const picked = replies.filter((r) => on(r) && rowOf(r));
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-label="Replies ready to send">
      <h2 className="text-base font-semibold">{replies.length} {replies.length === 1 ? "reply" : "replies"} ready to send</h2>
      {replies.map((r) => {
        const row = rowOf(r);
        return (
          <div key={r.id} className="flex flex-col gap-1.5 border-t py-2.5 text-sm first:border-t-0">
            <div className="flex items-center gap-2">
              <ChannelLogo channel={r.channel} />
              <b className="font-semibold">{row?.author ?? "Someone"}</b>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{row ? `“${row.text}”` : "Open this comment's post to send it"}</span>
              <label className="ml-auto flex items-center gap-1.5 text-xs"><input type="checkbox" checked={on(r)} disabled={!row || !!blockerOf(r) || emptyOf(r)} onChange={(e) => setTicked({ ...ticked, [r.id]: e.target.checked })} /> Send</label>
            </div>
            <Textarea rows={2} disabled={!row} aria-label={`Reply to ${row?.author ?? "this comment"}`} value={textOf(r)} onChange={(e) => setEdits({ ...edits, [r.id]: e.target.value })} />
            {emptyOf(r) && row && !blockerOf(r) ? <p role="alert" className="text-sm text-destructive-on-tint">Write a reply first.</p> : null}
            {blockerOf(r) ? <p role="alert" className="text-sm text-destructive-on-tint">{blockerOf(r)}</p> : null}
            {r.savedReplyTitle ? <span className="text-xs text-muted-foreground">From your saved reply “{r.savedReplyTitle}”</span> : null}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button disabled={picked.length === 0 || pending} onClick={() => onSend(picked.map((r) => ({ reply: r, row: rowOf(r)!, text: textOf(r).trim() })).filter((x) => x.text), replies.filter((r) => !picked.includes(r)))}>
          {picked.length ? `Send ${picked.length} ${picked.length === 1 ? "reply" : "replies"}` : "Send"}
        </Button>
        <Button variant="ghost" onClick={onNotNow}>Not now</Button>
      </div>
    </section>
  );
}
