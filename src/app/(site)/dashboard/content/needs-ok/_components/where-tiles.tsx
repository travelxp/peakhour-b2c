import Link from "next/link";
import { cn } from "@/lib/utils";
import { CONTENT_CALENDAR, CONTENT_CREATE } from "@/lib/content-nav";
import { fmtNum } from "@/lib/number-format";

function WhereTile({ label, n, text, href, here }: { label: string; n: number; text: string; href?: string; here?: boolean }) {
  const body = (
    <>
      <span className="font-semibold text-muted-foreground">{label}</span>
      <b className="font-display text-[1.375rem] font-semibold leading-tight tabular-nums">{fmtNum(n)}</b>
      <span className="text-muted-foreground">{text}</span>
    </>
  );
  const cls = cn("flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-3.5 py-2.5 text-[0.8125rem]", here ? "border-primary shadow-[inset_0_0_0_1px_var(--primary)]" : "hover:border-muted-foreground focus-visible:outline-2 focus-visible:outline-ring");
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls} aria-current="page">{body}</div>;
}

/** The three places a post lives: your drafts in Create, waiting here for your OK, scheduled on Calendar. Counts are the queue's own. */
export function WhereTiles({ needsOk, drafts, scheduled }: { needsOk: number; drafts: number; scheduled: number }) {
  return (
    <div aria-label="Where a post lives" className="grid gap-3 sm:grid-cols-3">
      <WhereTile label="Your drafts · in Create" n={drafts} href={`${CONTENT_CREATE}?drafts=1`} text="Saved in Create by you or your team, including posts you asked Peakhour to write. They never need an OK and have no end date." />
      <WhereTile label="Needs your OK · this page" n={needsOk} here text="Written by Peakhour by itself, or sent to you by a teammate who can’t publish. Nothing goes out until you approve." />
      <WhereTile label="Scheduled · on Calendar" n={scheduled} href={CONTENT_CALENDAR} text="Approved by you or scheduled by your team. They go out on time and never ask again, even if you change the time." />
    </div>
  );
}
