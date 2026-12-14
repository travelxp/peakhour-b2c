"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getAdsChannel, panelConnection, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";
import { LeadFormsPanel } from "./lead-forms-panel";

/**
 * The lead form card: "Edit form" opens the lead forms (design, publish, reword, archive, check with LinkedIn) in a dialog right here.
 * Leads themselves arrive in Leads. With LinkedIn not connected the button says where to connect instead of opening an empty panel.
 */
export function LeadFormCard() {
  const [open, setOpen] = useState(false);
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });
  const { isConnected } = panelConnection(integrations.data?.integrations ?? [], getAdsChannel("linkedin"));
  const known = !integrations.isPending && !integrations.isError;
  // A failed read says why and offers a retry: a disabled "Edit form" would wait for an answer that is not coming.
  const reason = integrations.error instanceof ApiError ? integrations.error.message : "Peakhour could not check your LinkedIn connection.";

  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="lead-form-card">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Lead forms</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          LinkedIn ·{" "}
          <Link href="/dashboard/leads" className="text-state-info-on-tint hover:underline">
            Open in Leads
          </Link>
        </span>
      </div>
      <p className="text-sm text-muted-foreground">A lead form reports leads and cost per lead, never sales. Create, edit and check your forms here.</p>
      <div className="flex flex-wrap gap-2">
        {integrations.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint" data-slot="lead-form-card-error">
            <span>{reason}</span>
            <Button size="sm" variant="outline" onClick={() => void integrations.refetch()} disabled={integrations.isFetching}>
              Try again
            </Button>
          </div>
        ) : known && !isConnected ? (
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/integrations">Connect LinkedIn Ads</Link>
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)} disabled={!known}>
            Edit form
          </Button>
        )}
      </div>
      <p className="text-micro text-muted-foreground">Not available yet: leads per form and a test lead need the Leads feed.</p>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Lead forms</DialogTitle>
            <DialogDescription>The forms your LinkedIn lead campaigns collect leads with.</DialogDescription>
          </DialogHeader>
          {open ? <LeadFormsPanel /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
