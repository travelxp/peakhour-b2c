"use client";

import { newActionKey } from "@/lib/api";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import { PriceButton } from "@/components/console/price-button";
import { commentsApi } from "@/lib/api/comments";
import { savedRepliesApi, type SavedReply, type SimilarMode } from "@/lib/api/saved-replies";
import { useActionCost } from "@/components/dashboard/action-cost";
import { consolePriceOf } from "@/lib/content-console";
import { priceLabel } from "@/components/console/price";
import { wordingsOf } from "@/lib/comment-view";

/**
 * The saved replies, shared with Inbox (Content > Comments). Each can have up to 4 wordings used in turn, with {first name}, {city} and {product} filled in for each person,
 * and a Similar comments setting: Off, Ask me first (2 Peaks per comment checked), or Send by itself (owners and admins, Instagram and Facebook only). No AI writes a wording
 * here: free, and a person chooses every word.
 */
const MAX_WORDINGS = 4;
const MODE_WORD: Record<SimilarMode, string> = { off: "Off", ask: "Ask me first", self: "Send by itself" };

function Words({ text }: { text: string }) {
  const parts = text.split(/(\{[a-z ]+\})/g);
  return <>{parts.map((p, i) => (/^\{[a-z ]+\}$/.test(p) ? <i key={i} className="rounded bg-state-info/12 px-0.5 not-italic text-state-info-on-tint">{p}</i> : <span key={i}>{p}</span>))}</>;
}

export function SavedRepliesSheet({ open, onOpenChange, replies, loading, failed, canChooseSelf, onRetry }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  replies: SavedReply[];
  loading: boolean;
  failed: boolean;
  canChooseSelf: boolean;
  onRetry: () => void;
}) {
  const qc = useQueryClient();
  const matchCost = priceLabel(consolePriceOf(useActionCost("commentsMatch")));
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["saved-replies"] });
  const setMode = useMutation({
    mutationFn: (v: { id: string; mode: SimilarMode }) => savedRepliesApi.update(v.id, { similarMode: v.mode }),
    onSuccess: refresh,
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Saved replies</SheetTitle>
          <SheetDescription>Shared with Inbox. {"{first name}"}, {"{city}"} and {"{product}"} are filled in from the comment.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-1 px-4 pb-6">
          <div><Button size="sm" variant="outline" onClick={() => setEditing("new")}>New saved reply</Button></div>
          {editing === "new" ? <Editor key="new" onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} /> : null}
          {loading ? <p role="status" className="py-3 text-sm text-muted-foreground">Loading saved replies…</p> : null}
          {failed ? <p role="alert" className="py-3 text-sm text-destructive-on-tint">Saved replies did not load. <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button></p> : null}
          {!loading && !failed && replies.length === 0 && editing !== "new" ? <p className="py-3 text-sm text-muted-foreground">No saved replies yet. Save the answer you give most.</p> : null}
          {replies.map((r) => {
            const words = wordingsOf(r);
            return (
              <div key={r.id} className="flex flex-col gap-1 border-t py-3 text-sm">
                <div className="flex items-center gap-2"><b className="flex-1 font-semibold">{r.title}</b><span className="text-xs text-muted-foreground">used {r.usageCount} times</span></div>
                <q className="text-muted-foreground [quotes:none]"><Words text={words[0] ?? r.body} /></q>
                <span className="text-xs text-muted-foreground">{words.length > 1 ? `${words.length} wordings, used in turn` : "1 wording"} · <Button size="sm" variant="ghost" onClick={() => setEditing(editing === r.id ? null : r.id)}>{editing === r.id ? "Close" : "Edit"}</Button></span>
                {editing === r.id ? <Editor key={r.id} reply={r} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} /> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={`mode-${r.id}`} className="text-xs text-muted-foreground">Similar comments</label>
                  <select id={`mode-${r.id}`} className="h-8 rounded-md border bg-background px-2 text-sm" value={r.similarMode} disabled={setMode.isPending} onChange={(e) => setMode.mutate({ id: r.id, mode: e.target.value as SimilarMode })}>
                    <option value="off">{MODE_WORD.off}</option>
                    <option value="ask">{MODE_WORD.ask}{matchCost ? ` ${matchCost} a comment` : ""}</option>
                    <option value="self" disabled={!canChooseSelf || (r.channels?.length === 1 && r.channels[0] === "linkedin")}>{MODE_WORD.self} (Instagram, Facebook)</option>
                  </select>
                </div>
              </div>
            );
          })}
          {setMode.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{setMode.error instanceof ApiError ? setMode.error.message : "That was not saved. Try again."}</p> : null}
          <p className="pt-2 text-xs text-muted-foreground">Never used for complaints, buying questions or comments with a link. Only owners and admins can choose Send by itself. LinkedIn always asks first.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Editor({ reply, onClose, onSaved }: { reply?: SavedReply; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(reply?.title ?? "");
  const [words, setWords] = useState<string[]>(reply ? wordingsOf(reply) : [""]);
  const writeCost = consolePriceOf(useActionCost("commentsWordings"));
  // two more wordings of the first one, to read, edit and save: nothing is saved by this, and it is charged only when two came back
  const write = useMutation({
    mutationFn: () => commentsApi.wordings(words[0]!.trim(), newActionKey()),
    onSuccess: (r) => setWords((cur) => [...cur.filter((w) => w.trim()), ...r.wordings].slice(0, MAX_WORDINGS)),
  });
  const save = useMutation({
    mutationFn: async () => {
      const [body, ...more] = words.map((w) => w.trim()).filter(Boolean);
      if (!title.trim() || !body) throw new Error("A title and the words are needed.");
      if (reply) return savedRepliesApi.update(reply.id, { title: title.trim(), body, bodies: more.length ? more : null });
      return savedRepliesApi.create({ title: title.trim(), body, ...(more.length ? { bodies: more } : {}) });
    },
    onSuccess: onSaved,
  });
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <label className="flex flex-col gap-1 text-xs font-medium">Title<input className="h-9 rounded-md border bg-background px-2 text-sm font-normal" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
      {words.map((w, i) => (
        <label key={i} className="flex flex-col gap-1 text-xs font-medium">{i === 0 ? "Words" : `Another wording ${i + 1}`}
          <Textarea rows={3} value={w} maxLength={1250} onChange={(e) => setWords(words.map((x, j) => (j === i ? e.target.value : x)))} />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {words.length < MAX_WORDINGS ? <Button size="sm" variant="ghost" onClick={() => setWords([...words, ""])}>Add another wording</Button> : null}
        {words.filter((w) => w.trim()).length <= MAX_WORDINGS - 2 ? <PriceButton size="sm" variant="outline" price={writeCost} disabled={!words[0]?.trim() || write.isPending} onClick={() => write.mutate()}>Write 2 more wordings</PriceButton> : null}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>
      </div>
      {write.isError ? <p role="alert" className="text-sm text-destructive-on-tint">Couldn&apos;t write more wordings just now. Write your own, or try again.</p> : null}
      {save.isError ? <p role="alert" className="text-sm text-destructive-on-tint">{save.error instanceof ApiError || save.error instanceof Error ? save.error.message : "That was not saved. Try again."}</p> : null}
    </div>
  );
}
