"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { audienceLibraryApi } from "@/lib/api/audiences";
import { useAuth } from "@/providers/auth-provider";
import { originIsOurs, originLabel } from "@/lib/audience-library-rules";
import { REACH_CHANNELS } from "@/lib/audience-channel-row";
import { presetFromSet } from "@/lib/campaign-audience-preset";
import { changeLog, doneLines, statusLine, whoRows } from "@/lib/audience-detail";
import { ChannelRow } from "./_components/channel-row";
import { ChangeAudienceDialog } from "./_components/change-audience-dialog";

/**
 * One audience: can each channel reach them, who they are, how it has done, what changed (Growth › Campaigns › Audiences).
 *
 * ★ONE ANSWER FIRST: "where can I reach these people?". The channels are four lines to compare, each with its size and what it could not
 * match, not four cards. Nothing the old page said is dropped: where it came from is the first line, the engine's objections sit beside the
 * result, and corrections are in "What changed".
 * ★THE HYPOTHESIS IS THE AUDIENCE; a channel's answer is a cache of it. A channel that matches badly is a worse fit, not a worse audience.
 * ★LOADING, NOT FOUND, PICK A BUSINESS and FAILED are four different pages (never "nothing here"). A viewer reads all of it; Check and Change are hidden.
 */
/** What to say when one audience will not load. Mirrors the list's own
 *  branching: the conditions are the route's, not this page's. */
function detailErrorState(error: unknown): {
  title: string;
  description: string;
  action?: { label: string; href: string };
  retry?: boolean;
} {
  const back = { label: "Back to your audiences", href: "/dashboard/growth/campaigns/audiences" };
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === "FORBIDDEN") {
    // ★NO ACTION, WHICH IS THE LIST'S RULE AND NOT A DIFFERENCE OF TASTE. The
    // list answers this same 403 with the same sentence and deliberately
    // offers no button; sending the customer "back to your audiences" walks
    // them from "Pick a business first" to "Pick a business first".
    return {
      title: "Pick a business first",
      description: "Audiences belong to one business.",
    };
  }
  if (code === "VALIDATION_ERROR") {
    return {
      title: "That isn't an audience link",
      description: "The address is missing part of an audience id.",
      action: back,
    };
  }
  if (error instanceof ApiError && error.status === 404) {
    return {
      title: "We couldn't find this audience",
      description: "It may belong to another business, or the link is wrong.",
      action: { label: "All audiences", href: back.href },
    };
  }
  return {
    title: "We couldn't load this audience.",
    description: "",
    retry: true,
  };
}

export default function AudienceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { business, user, org, orgs } = useAuth();
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  const canEdit = role === "owner" || role === "admin" || role === "editor";

  const set = useQuery({
    queryKey: ["audience-set", business?._id ?? "none", id],
    queryFn: () => audienceLibraryApi.getSet(id),
    retry: false,
  });
  const row = set.data?.set;
  const back = (
    <Link href="/dashboard/growth/campaigns/audiences" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
      ‹ Audiences
    </Link>
  );

  if (set.isPending) {
    return (
      <PageShell width="narrow">
        {back}
        <h1 className="sr-only">Audience</h1>
        <LoadingState shape="list" label="Loading this audience" />
      </PageShell>
    );
  }
  if (set.isError || !row) {
    const e = detailErrorState(set.error);
    return (
      <PageShell width="narrow">
        {back}
        <h1 className="sr-only">Audience</h1>
        {e.retry ? (
          <ErrorState what="this audience" onRetry={() => void set.refetch()} />
        ) : (
          <EmptyState title={e.title} text={e.description} action={e.action ? <Button asChild variant="outline"><Link href={e.action.href}>{e.action.label}</Link></Button> : undefined} />
        )}
      </PageShell>
    );
  }

  const canCheck = canEdit;
  const rows = whoRows(row);
  const done = doneLines(row);
  const log = changeLog(row, user?._id, row.createdAt);
  const hasHypothesis = rows.length > 0;
  // the channels the design lists, then any other a stored answer carries (a legacy row), so a known answer never vanishes
  const platforms = [...REACH_CHANNELS, ...row.channels.map((c) => c.platform).filter((p) => !(REACH_CHANNELS as readonly string[]).includes(p))];

  return (
    <PageShell width="narrow">
      <PageHeader
        title={row.name}
        description={row.explanation ?? row.description}
        actions={
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill tone={originIsOurs(row.source) ? "gold" : "info"}>{originLabel(row.source)}</StatusPill>
            {/* The new-campaign flow takes `?audience=<id>` and puts it in Who sees it. Hidden for a discarded or replaced audience, and for a viewer. */}
            {canEdit && row.status !== "discarded" && row.status !== "superseded" ? (
              presetFromSet(row).kind === "use" ? (
                <Button asChild>
                  <Link href={`/dashboard/growth/campaigns/new?audience=${encodeURIComponent(row.id)}`}>Use in a campaign</Link>
                </Button>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <Button disabled aria-describedby="aud-use-hint">Use in a campaign</Button>
                  <span id="aud-use-hint" className="text-xs text-muted-foreground">Check it on a channel first.</span>
                </span>
              )
            ) : null}
          </span>
        }
      />
      {back}
      {statusLine(row) ? <p role="note" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">{statusLine(row)}</p> : null}
      {row.source === "imported" ? (
        <p role="note" className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
          <b className="font-medium">Read from a campaign you ran.</b> We know who it was set to reach, but not why you chose them.
        </p>
      ) : null}

      <section aria-labelledby="aud-reach-h" className="rounded-lg border bg-card">
        <div className="flex items-baseline justify-between gap-2 px-4 py-3">
          <h2 id="aud-reach-h" className="text-sm font-semibold">Can each channel reach them?</h2>
          <span className="text-xs text-muted-foreground">checking spends no ad budget</span>
        </div>
        {platforms.map((p) => (
          <ChannelRow key={p} set={row} platform={p} canCheck={canCheck} />
        ))}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="aud-who-h" className="rounded-lg border bg-card p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 id="aud-who-h" className="text-sm font-semibold">Who they are</h2>
            {canEdit ? <ChangeAudienceDialog set={row} /> : null}
          </div>
          {hasHypothesis ? (
            <dl className="divide-y text-sm">
              {rows.map((r) => (
                <div key={r.attribute} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                  <dt className="w-28 shrink-0 text-xs text-muted-foreground">{r.label}</dt>
                  <dd className="min-w-0 flex-1">{r.value}</dd>
                  {r.changed ? <StatusPill tone="gold">You changed this</StatusPill> : null}
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">This one was read off a campaign as it ran, so there is no plain-language description of who it targets, only each channel&apos;s own targeting.</p>
          )}
          {row.hypothesis?.rationale ? (
            <p className="mt-2 text-xs text-muted-foreground"><b className="font-medium text-foreground">Why these people:</b> {row.hypothesis.rationale}</p>
          ) : null}
        </section>

        <section aria-labelledby="aud-done-h" className="rounded-lg border bg-card p-4">
          <h2 id="aud-done-h" className="mb-2 text-sm font-semibold">How it has done</h2>
          {done.neverUsed ? <p className="text-sm text-muted-foreground">No campaign has used it yet.</p> : null}
          <ul className="divide-y text-sm">
            {done.lines.map((l) => (
              <li key={l.key} className="py-2">
                <b className="block font-medium">{l.title}</b>
                {l.detail ? <span className="text-xs text-muted-foreground">{l.detail}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">What changed, and when</summary>
        <div className="space-y-1 border-t px-4 py-3 text-sm">
          {log.map((l, i) => (
            <p key={`${l.at}:${i}`} className="flex gap-3">
              <span className="w-14 shrink-0 text-xs text-muted-foreground">{l.when}</span>
              <span>{l.text}</span>
            </p>
          ))}
          <p className="pt-1 text-xs text-muted-foreground">
            Your changes teach Peakhour what to suggest next. See{" "}
            <Link href="/dashboard/growth/campaigns/audiences/business" className="underline">what it has learned</Link>.
          </p>
        </div>
      </details>
    </PageShell>
  );
}
