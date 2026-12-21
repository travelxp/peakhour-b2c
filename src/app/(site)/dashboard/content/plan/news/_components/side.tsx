"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ActionCostShort } from "@/components/dashboard/action-cost";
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

/** "Write news for me": owners and admins. Off means no news is read or written for this business. */
export function WriteNewsSwitch({ data }: { data: PlanNews }) {
  const qc = useQueryClient();
  const note = useRoleNote("manage", "change this");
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
  return (
    <section aria-label="Write news for me" className="flex items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm">
      <span className="min-w-0 flex-1">
        <label htmlFor="write-news" className="font-medium">Write news for me</label>
        <span className="block text-micro text-muted-foreground">{data.mayPostBySelf ? "Stories the sources strongly agree on may be posted without you." : "Nothing is posted until you approve it."}</span>
        {note ? <span className="block text-micro text-muted-foreground">{note}</span> : null}
      </span>
      <Switch id="write-news" checked={data.writeNewsForMe} disabled={!!note || set.isPending} onCheckedChange={(on) => set.mutate(on)} />
    </section>
  );
}

