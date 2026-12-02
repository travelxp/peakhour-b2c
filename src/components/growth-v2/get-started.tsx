"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bot, MousePointerClick } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageShell } from "@/components/dashboard/page-shell";
import { api } from "@/lib/api";
import { useConfirmPlan } from "@/lib/api/growth-v2";
import { sendErrorMessage } from "@/lib/growth-v2-firstrun";
import { FIRST_RUN_ROUTE } from "@/lib/growth-v2-nav";
import {
  CONNECT_AD_ACCOUNT_HREF,
  manualCampaignLinks,
  parsePendingPlan,
  pendingPlanKey,
  serializePendingPlan,
  type ManualCampaignLink,
  type PendingPlan,
} from "@/lib/growth-v2-setup";
import type { AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";
import { useAuth } from "@/providers/auth-provider";
import { PageHead } from "./page-head";

/** Remember that a plan was sent for confirmation (GM-2). The api does not say so; see `PENDING_PLAN_TTL_MS`. Never throws. */
export function rememberPendingPlan(businessId: string | undefined, body: Parameters<typeof serializePendingPlan>[0]): void {
  if (!businessId) return;
  try {
    window.localStorage.setItem(pendingPlanKey(businessId), serializePendingPlan(body, Date.now()));
  } catch {
    // Private window or blocked storage: the confirmation still works, Growth home just cannot say it is waiting.
  }
}

function readPendingPlan(businessId: string | undefined): PendingPlan | undefined {
  if (!businessId) return undefined;
  try {
    return parsePendingPlan(window.localStorage.getItem(pendingPlanKey(businessId)), Date.now());
  } catch {
    return undefined;
  }
}

export interface GetStartedViewProps {
  /** Present while a plan was sent and its WhatsApp confirmation has not come back. */
  pending?: PendingPlan;
  /** One per connected channel; `undefined` while the connections load (nothing is claimed either way). */
  links: ManualCampaignLink[] | undefined;
  onResend?: () => void;
  resending?: boolean;
  resent?: boolean;
  resendError?: string;
}

/**
 * Growth home before there is a plan (GM-2): ONE screen, two ways in. Peakhour runs the ads (First run, ending in one WhatsApp
 * confirmation), or the merchant creates a campaign themselves (no Growth setup, no WhatsApp, saved paused).
 *
 * While a sent plan waits for its confirmation the first choice becomes that waiting, with Resend and Change answers, and the
 * manual card stays under it.
 */
export function GetStartedView(p: GetStartedViewProps) {
  return (
    <PageShell width="wide">
      <PageHead title="Get started" description="Two ways to run ads. Pick one now; you can use the other any time." />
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
                Answer three questions and Peakhour drafts a plan: what you want more of, what you can spend, where to run it. It ends with one confirmation on WhatsApp. Nothing spends until you give it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href={FIRST_RUN_ROUTE}>Set up Growth</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        <ManualCampaignCard links={p.links} />
      </div>
    </PageShell>
  );
}

/** "Create a campaign yourself": a button per connected channel, or a way to connect one. */
export function ManualCampaignCard({ links }: { links: ManualCampaignLink[] | undefined }) {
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
        {links === undefined ? null : links.length === 0 ? (
          <Button asChild variant="outline">
            <Link href={CONNECT_AD_ACCOUNT_HREF}>Connect an ad account</Link>
          </Button>
        ) : (
          links.map((l) => (
            <Button key={l.key} asChild variant="outline">
              <Link href={l.href}>{l.label}</Link>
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
  const links = integrations.data ? manualCampaignLinks(integrations.data.integrations) : undefined;
  const resend = () => {
    if (!pending) return;
    confirm.mutate(pending.body, {
      onSuccess: () => {
        rememberPendingPlan(businessId, pending.body);
        setStamp((n) => n + 1);
      },
    });
  };
  return (
    <GetStartedView
      pending={pending}
      links={links}
      onResend={resend}
      resending={confirm.isPending}
      resent={confirm.isSuccess}
      resendError={confirm.isError ? sendErrorMessage(confirm.error) : undefined}
    />
  );
}
