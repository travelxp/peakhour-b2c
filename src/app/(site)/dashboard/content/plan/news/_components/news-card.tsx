"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelIconCompact } from "@/components/brand/channel-icon";
import { StatusPill } from "@/components/console/status-pill";
import { RoleFence } from "@/components/role-fence";
import { needsOkApi, needsOkKeys } from "@/hooks/use-needs-ok";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { CONNECTION_WORDS } from "@/lib/channel-connection";
import { errorWords } from "@/lib/content-needs-ok";
import { CONTENT_CALENDAR } from "@/lib/content-nav";
import { needsOkLink } from "@/lib/needs-ok-link";
import type { NewsStory } from "../_lib/news-api";
import { RELIABILITY_WORDS, ROLE_WORDS, agreeLabel, expiryLabel, paragraphs, sourceLine, shortDate } from "../_lib/news-view";
import { ApproveBox } from "./approve-box";

const ACCOUNTS = "/dashboard/integrations";

/** A line the page says in a box, not a toast: it stays until the situation changes. */
function Banner({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-sm">
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}

/**
 * One news draft: the post as it will go out, where it comes from (Main source, Says the same, Checked against), the checks it passed, and the decision.
 * The scheduling box opens only after Approve and schedule is pressed.
 */
export function NewsCard({ story, zone, disconnected, reconnect = [] }: { story: NewsStory; zone: string; disconnected: string[]; reconnect?: string[] }) {
  const { row, proof } = story;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [taken, setTaken] = useState<null | { calendar?: boolean }>(null);
  const approveRef = useRef<HTMLButtonElement>(null);
  const roleNote = useRoleNote("edit", "approve");
  const agree = agreeLabel(proof.sources.length);
  const channels = row.channels.filter((c) => c.chosen);
  const refresh = () => { for (const key of [needsOkKeys.all, ["pipeline-ideas"], ["needs-you"]]) void qc.invalidateQueries({ queryKey: key }); };

  const notNow = useMutation({
    mutationFn: () => needsOkApi.remove(row),
    onSuccess: () => {
      refresh();
      toast.success("Set aside. You can bring it back for 30 days.", { action: { label: "Undo", onClick: () => void needsOkApi.restore(row).then(refresh).catch((e) => toast.error(errorWords(e, zone))) } });
    },
    onError: (e) => toast.error(errorWords(e, zone)),
  });

  // WHY THIS PERSON CANNOT DECIDE is the api's own sentence (`cannotDecideWhy`, the one Needs your OK shows); only when it sent none does the page say it from the role.
  const cannot = !row.canDecide ? (row.cannotDecideWhy ?? (roleNote ? "You can read drafts, not approve them." : "You changed this draft, so someone else has to approve it.")) : null;
  // TWO GROUPS, each with its own sentence and button: a channel whose login STOPPED is reconnected, one that was never connected is connected. (A mix used to say "not connected" for both.)
  const stoppedChannels = channels.filter((c) => reconnect.includes(c.channel));
  const missingChannels = channels.filter((c) => disconnected.includes(c.channel) && !reconnect.includes(c.channel));

  return (
    <div className="flex flex-col gap-3">
      <article aria-label={row.title} className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">{row.title}</h2>
          <span className="ml-auto"><StatusPill tone="high">{expiryLabel(story.expiresAt, zone)}</StatusPill></span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {channels.map((c) => <StatusPill key={c.channel} tone="info"><ChannelIconCompact channel={c.channel} /> {c.name}</StatusPill>)}
          {agree ? <StatusPill tone="ok">{agree}</StatusPill> : null}
          <span className="text-micro text-muted-foreground">
            Written by Peakhour{row.writtenAt ? ` on ${shortDate(row.writtenAt, zone)}` : ""} · the same post as in <Link className="underline" href={needsOkLink("news", row.id)}>Needs your OK</Link>
          </span>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border bg-background px-4 py-3 text-sm leading-relaxed">
          {paragraphs(story.text).map((p, i) => <p key={i} className="m-0 whitespace-pre-wrap">{p}</p>)}
        </div>

        {proof.saved ? (
          <section aria-label="Where this comes from" className="flex flex-col gap-1">
            <h3 className="text-[0.8125rem] font-semibold">Where this comes from</h3>
            <ul className="m-0 flex list-none flex-col p-0">
              {proof.sources.map((s, i) => (
                <li key={`${s.name}-${i}`} className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t py-2 text-sm max-sm:grid-cols-1">
                  <span className="text-micro font-semibold text-muted-foreground">{ROLE_WORDS[s.role]}</span>
                  <span className="min-w-0"><b className="font-medium">{s.name}</b>{sourceLine(s, zone) ? <span className="block truncate text-micro text-muted-foreground">{sourceLine(s, zone)}</span> : null}</span>
                  <span className="flex items-center gap-2">
                    {s.reliability ? <StatusPill tone={s.reliability === "unproven" ? "med" : "ok"}>{RELIABILITY_WORDS[s.reliability]}</StatusPill> : null}
                    {s.url ? <Button asChild size="sm" variant="ghost"><a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`Read ${s.name}${s.publishedAt ? `, ${shortDate(s.publishedAt, zone)}` : ""}, opens in a new tab`}>Read it <ArrowUpRight aria-hidden /></a></Button> : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Banner><b>No sources were saved for this draft.</b> Check the facts yourself before you approve it.</Banner>
        )}

        <details className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">
          <summary className="cursor-pointer font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">Checks before it reached you: {proof.allPassed ? "all passed" : `${proof.checks.filter((c) => c.ok).length} of ${proof.checks.length} passed`}</summary>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 pt-3">
            {proof.checks.map((c) => (
              <li key={c.key} className="flex items-start gap-2">
                <span aria-hidden className={c.ok ? "text-success-on-tint" : "text-warning-on-tint"}>{c.ok ? "✓" : "!"}</span>
                <span><b className="font-medium">{c.title}</b><span className="block text-micro text-muted-foreground"><span className="sr-only">{c.ok ? "Passed. " : "Not checked. "}</span>{c.detail}</span></span>
              </li>
            ))}
          </ul>
        </details>

        {cannot ? <Banner><b>{cannot}</b></Banner> : null}
        {stoppedChannels.length > 0 ? (
          <Banner action={<Button asChild size="sm" variant="outline"><Link href={ACCOUNTS}>Reconnect</Link></Button>}>
            <b>{stoppedChannels.map((c) => c.name).join(" and ")}: {CONNECTION_WORDS.needs_reconnect.toLowerCase()}.</b> Reconnect {stoppedChannels.length === 1 ? "it" : "them"}, or choose another channel.
          </Banner>
        ) : null}
        {missingChannels.length > 0 ? (
          <Banner action={<Button asChild size="sm" variant="outline"><Link href={ACCOUNTS}>Connect</Link></Button>}>
            <b>{missingChannels.map((c) => c.name).join(" and ")} {missingChannels.length === 1 ? "is" : "are"} not connected.</b> Connect {missingChannels.length === 1 ? "it" : "them"}, or choose another channel.
          </Banner>
        ) : null}
        {taken ? (
          <Banner action={<Button asChild size="sm" variant="outline"><Link href={CONTENT_CALENDAR}>Open Calendar</Link></Button>}><b>Someone else has already dealt with this draft.</b> Open Calendar to see when it goes out.</Banner>
        ) : null}

        <RoleFence needs="edit" what="approve this draft" hideNote>
          <div className="flex flex-wrap items-center gap-2">
            <Button ref={approveRef} type="button" aria-expanded={open} disabled={!row.canDecide || !row.actions.includes("approve")} title={row.cannotDecideWhy ?? undefined} onClick={() => setOpen((v) => !v)}>Approve and schedule</Button>
            <Button asChild variant="outline"><Link href={needsOkLink("news", row.id)}>Edit</Link></Button>
            <Button type="button" variant="ghost" disabled={notNow.isPending || !row.actions.includes("remove")} onClick={() => notNow.mutate()}>Not now</Button>
          </div>
        </RoleFence>
      </article>

      <ApproveBox story={story} zone={zone} open={open} onClose={() => setOpen(false)} returnFocusTo={approveRef} onDone={(w) => { setOpen(false); if (w.calendar) setTaken(w); }} />
    </div>
  );
}
