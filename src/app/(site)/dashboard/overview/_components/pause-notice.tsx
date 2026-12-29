"use client";

import * as React from "react";
import Link from "next/link";
import { CirclePause, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBusinessZone } from "@/hooks/use-business-zone";
import { useClosePauseNotice, usePauseNotice, type PauseNotice as Notice } from "@/hooks/use-pause-notice";
import { whenLabel } from "@/lib/content-needs-ok";
import { openFeedback } from "@/lib/dashboard-events";

const linkCls = "font-medium underline underline-offset-2";

/** "Since today, 11:20 am. " on the business's clock. ★Nothing at all while the zone or the time is not known: never a guessed one. */
export function sinceWords(since: string | null, zone: string | null, now: Date = new Date()): string {
  const when = since && zone ? whenLabel(since, zone, now) : "";
  return when ? `Since ${when.replace(/^Today/, "today")}. ` : "";
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

function Head({ icon, title, children, action }: { icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden className="grid size-[30px] flex-none place-items-center rounded-lg bg-background">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}

function Paused({ notice, zone }: { notice: Extract<Notice, { state: "paused" }>; zone: string | null }) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  return (
    <section data-slot="pause-notice" aria-label="Automatic work is paused" className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3.5 text-sm">
      <Head icon={<CirclePause className="size-4 text-warning-on-tint" />} title="Peakhour has paused automatic work on your account">
        {sinceWords(notice.since, zone)}
        {notice.sentence}
      </Head>
      <div className="flex flex-wrap gap-2 sm:ml-[42px]">
        <Button type="button" size="sm" onClick={() => openFeedback()}>
          Raise a ticket
        </Button>
        <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          {open ? "Hide details" : "What this means"}
        </Button>
      </div>
      <div id={id} hidden={!open} className="border-t border-warning/40 pt-3 sm:ml-[42px]">
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <h3 className="font-semibold">Waiting</h3>
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-[18px]">
              <li>Posts, including ones you scheduled</li>
              <li>WhatsApp campaigns and cart reminders</li>
              <li>New offers, price changes and ad changes</li>
              <li>
                The store assistant. Shopper chats come to your{" "}
                <Link href="/dashboard/inbox" prefetch={false} className={linkCls}>
                  Inbox
                </Link>
                , and shoppers are told your team will reply
              </li>
            </ul>
          </div>
          <div>
            <h3 className="font-semibold">Still working</h3>
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-[18px]">
              <li>Anything you press yourself, such as publishing a post or sending a reply</li>
              <li>
                Ads that are already running. They keep spending; you can pause them in{" "}
                <Link href="/dashboard/growth/campaigns" prefetch={false} className={linkCls}>
                  Campaigns
                </Link>
              </li>
              <li>Discounts already set up in your store</li>
            </ul>
          </div>
        </div>
        <p className="mt-3">
          Waiting work uses no Peaks. When we turn this back on, it carries on. A post or campaign that is more than 24 hours late is not sent, and we tell you which.
        </p>
      </div>
    </section>
  );
}

function Line({ bold, children, action }: { bold: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 sm:ml-[42px]">
      <span className="min-w-48 flex-1">
        <b className="font-semibold">{bold}</b> {children}
      </span>
      {action}
    </div>
  );
}

function BackOn({ notice, zone }: { notice: Extract<Notice, { state: "back_on" }>; zone: string | null }) {
  const close = useClosePauseNotice();
  const { posts, campaigns, repeats } = notice.notSent;
  return (
    <section data-slot="pause-notice" aria-label="Automatic work is back on" className="flex flex-col gap-3 rounded-lg border border-success/40 bg-success/10 px-4 py-3.5 text-sm">
      <Head
        icon={<CirclePlay className="size-4 text-success-on-tint" />}
        title="Peakhour’s automatic work is back on"
        action={
          <Button type="button" size="sm" variant="ghost" disabled={close.isPending} onClick={() => close.mutate(notice.since)}>
            {close.isPending ? "Closing…" : "Close"}
          </Button>
        }
      >
        {sinceWords(notice.since, zone)}
        {/* ★The business's own Emergency stop still holds everything: saying "started again" would be untrue. */}
        {notice.emergencyStop ? (
          <>
            Your{" "}
            <Link href="/dashboard/settings/autonomy" prefetch={false} className={linkCls}>
              Emergency stop
            </Link>{" "}
            is still on.
          </>
        ) : (
          "Work that was waiting has started again."
        )}
      </Head>
      {posts > 0 ? (
        <Line
          bold={`${many(posts, "post was", "posts were")} not sent.`}
          action={
            <Button asChild size="sm">
              <Link href="/dashboard/calendar">{posts === 1 ? "Choose a new time" : "Choose new times"}</Link>
            </Button>
          }
        >
          {posts === 1 ? "It was" : "They were"} more than a day late.
        </Line>
      ) : null}
      {campaigns > 0 ? (
        <Line
          bold={`${many(campaigns, "WhatsApp campaign was", "WhatsApp campaigns were")} not sent.`}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/commerce/promos">{campaigns === 1 ? "See the campaign" : "See the campaigns"}</Link>
            </Button>
          }
        >
          {campaigns === 1 ? "It was" : "They were"} more than a day late.
        </Line>
      ) : null}
      {repeats > 0 ? <Line bold={`${many(repeats, "repeating post", "repeating posts")} missed a time.`}>The next one goes out as planned.</Line> : null}
    </section>
  );
}

/**
 * Home's notice when Peakhour's own team pauses this account's automatic work, and when it is back on (approved 2026-12-29: Console prototype, Home, situations 10 and 11).
 * Nothing when neither is true. ★A read that failed says so: it is never "not paused".
 */
export function PauseNotice() {
  const { data, isError, isFetching, refetch } = usePauseNotice();
  const zone = useBusinessZone();
  if (data?.state === "paused") return <Paused notice={data} zone={zone} />;
  if (data?.state === "back_on") return <BackOn notice={data} zone={zone} />;
  if (data || !isError) return null;
  return (
    <div role="alert" data-slot="pause-notice-error" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <span>We could not check whether Peakhour has paused automatic work on your account.</span>
      <button type="button" className={linkCls} disabled={isFetching} onClick={() => void refetch()}>
        {isFetching ? "Checking…" : "Try again"}
      </button>
    </div>
  );
}
