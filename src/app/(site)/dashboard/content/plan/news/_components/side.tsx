"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { ActionCostShort, useActionCost } from "@/components/dashboard/action-cost";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { CONTENT_PLAN } from "@/lib/content-nav";
import { planApi } from "../../_lib/plan-api";
import { newsKeys, planNewsApi, type PlanNews } from "../_lib/news-api";

function Panel({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex items-baseline gap-2">
        <h2 id={id} className="font-display text-[0.9375rem] font-semibold">{title}</h2>
        {aside !== undefined ? <span className="ml-auto text-sm text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** "Checked, not written yet": news ideas whose sources agree but that nobody has drafted. They are the same ideas as on the Ideas page. */
export function NotWrittenPanel({ items }: { items: PlanNews["notWritten"] }) {
  const qc = useQueryClient();
  const aside = useMutation({
    mutationFn: (id: string) => planApi.setAside(id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["pipeline-ideas"] }); toast.success("Set aside. It will not come back on its own."); },
    onError: () => toast.error("Couldn't set that aside. It is still in your list."),
  });
  if (items.length === 0) return null;
  return (
    <Panel id="news-not-written" title="Checked, not written yet" aside={`${items.length} ${items.length === 1 ? "story" : "stories"}`}>
      <ul className="m-0 flex list-none flex-col p-0">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm first:border-t-0">
            <span className="min-w-0 flex-1">
              <b className="font-medium">{i.title}</b>
              <span className="block text-micro text-muted-foreground">{i.sourceCount >= 2 ? `${i.sourceCount} sources agree · ` : ""}the same idea as in <Link className="underline" href={CONTENT_PLAN}>Ideas</Link></span>
            </span>
            <Button asChild size="sm"><Link href={`/dashboard/strategist/${i.id}`}>Draft it<ActionCostShort action="contentDraft" prefix=" · " /></Link></Button>
            <Button type="button" size="sm" variant="ghost" disabled={aside.isPending && aside.variables === i.id} onClick={() => aside.mutate(i.id)}>Not now</Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function WaitingPanel({ waiting }: { waiting: PlanNews["waiting"] }) {
  return (
    <Panel id="news-waiting" title="Waiting for a second source" aside={waiting.count}>
      {waiting.count === 0 ? <p className="m-0 text-sm text-muted-foreground">Nothing is waiting. A story that only one site has reported shows here.</p> : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-muted-foreground">
          {waiting.shown.map((w, i) => <li key={`${w.title}-${i}`}>{w.title}{w.sourceName ? ` · ${w.sourceName}` : ""}</li>)}
          {waiting.count > waiting.shown.length ? <li>and {waiting.count - waiting.shown.length} more</li> : null}
        </ul>
      )}
      <p className="m-0 text-sm text-muted-foreground">If nobody else reports them, they drop off by themselves.</p>
    </Panel>
  );
}

/** The price of one article in Peaks, to the next 5 (a ceiling, never a round-down): "loading" while the rate card is on its way, `null` when it has no price for it (the page then says where the price is). */
export function articlePeaks(cost: ReturnType<typeof useActionCost>): number | "free" | "loading" | null {
  if (cost.state === "loading") return "loading";
  if (cost.state === "free") return "free";
  return cost.state === "priced" ? Math.ceil(cost.peaks / 5) * 5 : null;
}

/** What "Post news without asking me" means right now, in the words the switch shows: off, not in the plan, on with no channel set to post by itself, or on. */
export function skipLine(data: Pick<PlanNews, "skipLastLook" | "skipAllowed" | "selfChannels">, note: string | null): string {
  if (note) return note;
  if (!data.skipLastLook) return data.skipAllowed ? "Off: every post waits for your OK. Turn it on and new news is posted for you, on the channels you set to Post by itself in Autonomy." : "Not in your plan: every post waits for your OK.";
  if (data.selfChannels.length === 0) return "On, but no news channel is set to Post by itself in Autonomy, so every post still waits for your OK. Set one there.";
  return "On: news written from now on is posted for you without your OK, on the channels you set to Post by itself in Autonomy. The Emergency stop in Autonomy stops it. A post you approve yourself is always yours.";
}

/** "Write news for me": owners and admins. Off means no news is read or written for this business. Turning it ON asks first, and says what each article costs. */
export function WriteNewsSwitch({ data }: { data: PlanNews }) {
  const qc = useQueryClient();
  const note = useRoleNote("manage", "change this");
  const price = articlePeaks(useActionCost("newsWrite"));
  const [asking, setAsking] = useState(false);
  const set = useMutation({
    mutationFn: (on: boolean) => planNewsApi.setWriteNews(on),
    onMutate: async (on) => {
      await qc.cancelQueries({ queryKey: newsKeys.read });
      const prior = qc.getQueryData<PlanNews>(newsKeys.read);
      if (prior) qc.setQueryData<PlanNews>(newsKeys.read, { ...prior, writeNewsForMe: on });
      return { prior };
    },
    onError: (_e, _on, ctx) => { if (ctx?.prior) qc.setQueryData(newsKeys.read, ctx.prior); toast.error("Couldn't change that. It is as it was."); },
    onSettled: () => void qc.invalidateQueries({ queryKey: newsKeys.read }),
  });
  const skip = useMutation({
    mutationFn: (on: boolean) => planNewsApi.setSkipLastLook(on),
    onMutate: async (on) => {
      await qc.cancelQueries({ queryKey: newsKeys.read });
      const prior = qc.getQueryData<PlanNews>(newsKeys.read);
      if (prior) qc.setQueryData<PlanNews>(newsKeys.read, { ...prior, skipLastLook: on });
      return { prior };
    },
    onError: (_e, _on, ctx) => { if (ctx?.prior) qc.setQueryData(newsKeys.read, ctx.prior); toast.error("Couldn't change that. It is as it was."); },
    onSettled: () => void qc.invalidateQueries({ queryKey: newsKeys.read }),
  });
  return (
    <>
      <section aria-label="Write news for me" className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1">
            <label htmlFor="write-news" className="font-medium">Write news for me</label>
            <span className="block text-micro text-muted-foreground">{data.mayPostBySelf ? "Stories the sources strongly agree on may be posted without you." : "Nothing is posted until you approve it."}</span>
            {note ? <span className="block text-micro text-muted-foreground">{note}</span> : null}
          </span>
          <Switch id="write-news" checked={data.writeNewsForMe} disabled={!!note || set.isPending} onCheckedChange={(on) => (on ? setAsking(true) : set.mutate(false))} />
        </div>
        <div className="flex items-center gap-2 border-t pt-3">
          <span className="min-w-0 flex-1">
            <label htmlFor="post-without-asking" className="font-medium">Post news without asking me</label>
            <span className="block text-micro text-muted-foreground">{skipLine(data, note)}</span>
          </span>
          <Switch id="post-without-asking" checked={data.skipLastLook} disabled={!!note || skip.isPending || (!data.skipAllowed && !data.skipLastLook)} onCheckedChange={(on) => skip.mutate(on)} />
        </div>
      </section>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write news for you?</AlertDialogTitle>
            <AlertDialogDescription>
              {price === "loading" ? "Checking the price…" : price === null ? "Each article it writes uses Peaks. The price is on your Peaks page." : price === "free" ? "Each article it writes is free." : `Each article it writes uses ${price} Peaks.`} You only pay for an article that is written and saved. Nothing is posted until you approve it{data.mayPostBySelf ? ", except stories the sources strongly agree on" : ""}. You can turn this off any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction disabled={price === "loading"} onClick={() => set.mutate(true)}>Turn it on</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
