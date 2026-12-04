"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bot, MousePointerClick } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageShell } from "@/components/dashboard/page-shell";
import { api } from "@/lib/api";
import { useConfirmPlan } from "@/lib/api/growth-v2";
import { sendErrorMessage } from "@/lib/growth-v2-firstrun";
import { CAMPAIGNS_ROUTE, FIRST_RUN_ROUTE } from "@/lib/growth-v2-nav";
import { CONNECT_AD_ACCOUNT_HREF, hasAdConnection, newCampaignOptions, type NewCampaignOption } from "@/lib/growth-v2-setup";
import { readPendingPlan, type PendingPlan } from "@/lib/growth-v2-pending";
import type { AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";
import { useAuth } from "@/providers/auth-provider";
import { PageHead } from "./page-head";
import { NewCampaignButtonView } from "./new-campaign-button";

export interface GetStartedViewProps {
  /** Present while a plan was sent and its WhatsApp confirmation has not come back. */
  pending?: PendingPlan;
  /** One row per ad channel (NC-1, `newCampaignOptions`); `undefined` while the connections load (nothing is claimed either way). */
  links: NewCampaignOption[] | undefined;
  /** An ad connection exists even though no channel has a New campaign entry (LinkedIn, or a stale one). */
  hasConnection?: boolean;
  /** The New campaign button (NC-1), handed in so this view stays free of the connections query. */
  newCampaign?: ReactNode;
  onResend?: () => void;
  resending?: boolean;
  resent?: boolean;
  resendError?: string;
}

/**
 * Growth home before there is a plan (GM-2): ONE screen, two ways in. Peakhour runs the ads (First run, ending in one WhatsApp
 * Start plan press), or the merchant creates a campaign themselves (no Growth setup, no WhatsApp, saved paused).
 *
 * While a sent plan waits for its confirmation the first choice becomes that waiting, with Resend and Change answers, and the
 * manual card stays under it.
 */
export function GetStartedView(p: GetStartedViewProps) {
  return (
    <PageShell width="wide">
      <PageHead title="Get started" description="Two ways to run ads. Pick one now; you can use the other any time." actions={p.newCampaign} />
      {p.pending ? (
        <Card data-testid="waiting-for-whatsapp">
          <CardHeader>
            <CardTitle>Waiting for your confirmation on WhatsApp</CardTitle>
            <CardDescription>
              We sent your plan to WhatsApp with a link. Open it, enter the six-digit code we text you, and the plan starts. The link works for 24 hours. Until then nothing spends.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={p.onResend} disabled={p.resending}>
              {p.resending ? "Sending…" : "Send the link again"}
            </Button>
            <Button asChild variant="outline">
              <Link href={FIRST_RUN_ROUTE}>Change my answers</Link>
            </Button>
            {p.resent ? <span role="status" className="text-sm text-muted-foreground">Sent again. Check WhatsApp.</span> : null}
            {p.resendError ? <span role="alert" className="text-sm text-destructive">{p.resendError}</span> : null}
          </CardContent>
        </Card>
      ) : null}
      <div className={p.pending ? "" : "grid gap-4 md:grid-cols-2"}>
        {p.pending ? null : (
          <Card data-testid="run-your-ads">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bot aria-hidden className="size-4" />
                Let Peakhour run your ads
              </CardTitle>
              <CardDescription>
                Answer three questions and Peakhour drafts a plan: what you want more of, what you can spend, where to run it. It ends with Start plan, which an owner or admin presses. Nothing spends until it is pressed.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href={FIRST_RUN_ROUTE}>Set up Growth</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        <ManualCampaignCard links={p.links} hasConnection={p.hasConnection} />
      </div>
    </PageShell>
  );
}

/** "Create a campaign yourself": a button per connected channel, or a way to connect one. */
export function ManualCampaignCard({ links, hasConnection = false }: { links: NewCampaignOption[] | undefined; hasConnection?: boolean }) {
  // Only live account-based channels get a button here; the rest (LinkedIn, reconnect, connect, TikTok) are in the New campaign menu, which reads the same rows.
  // LinkedIn is left to the menu: it starts from a post, not from an account, budget and ad.
  const ready = links?.filter((l) => l.state === "connected" && l.key !== "linkedin");
  return (
    <Card data-testid="create-yourself">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MousePointerClick aria-hidden className="size-4" />
          Create a campaign yourself
        </CardTitle>
        <CardDescription>No Growth setup and no WhatsApp. Choose your account, set a budget, add your ad. It&apos;s saved paused, so nothing runs or costs anything until you turn it on.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {ready === undefined ? null : ready.length === 0 ? (
          <Button asChild variant="outline">
            {hasConnection ? <Link href={CAMPAIGNS_ROUTE}>Open Ad campaigns</Link> : <Link href={CONNECT_AD_ACCOUNT_HREF}>Connect an ad account</Link>}
          </Button>
        ) : (
          ready.map((l) => (
            <Button key={l.key} asChild variant="outline">
              <Link href={l.href ?? CAMPAIGNS_ROUTE}>{`New ${l.label} campaign`}</Link>
            </Button>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/** The screen, wired to the connections, the remembered send and the resend. */
export function GetStarted() {
  const { business } = useAuth();
  const businessId = business?._id;
  // Read from storage in render (the dashboard only renders this after sign-in, never on the server); `stamp` re-reads after a resend.
  const [stamp, setStamp] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `stamp` is the re-read trigger, not a value the read uses
  const pending = useMemo(() => readPendingPlan(businessId), [businessId, stamp]);
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });
  const confirm = useConfirmPlan();
  const links = integrations.data ? newCampaignOptions(integrations.data.integrations) : undefined;
  const hasConnection = integrations.data ? hasAdConnection(integrations.data.integrations) : false;
  const resend = () => {
    if (!pending) return;
    confirm.mutate(pending.body, {
      onSuccess: () => {
        setStamp((n) => n + 1);
      },
    });
  };
  return (
    <GetStartedView
      pending={pending}
      links={links}
      newCampaign={<NewCampaignButtonView integrations={integrations.data?.integrations} loading={integrations.isPending} error={integrations.isError && !integrations.data} />}
      hasConnection={hasConnection}
      onResend={resend}
      resending={confirm.isPending}
      resent={confirm.isSuccess}
      resendError={confirm.isError ? sendErrorMessage(confirm.error) : undefined}
    />
  );
}
