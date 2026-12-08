"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HomeRefusalCode } from "@/lib/api/growth-v2";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import { MetaQuickStart } from "./meta-quick-start";

/** The two refusals the api gives instead of a page: no mandate, or no business clock. */
export function NotSetUp({ code }: { code: HomeRefusalCode }) {
  const noMandate = code === "NO_MANDATE";
  return (
    <PageShell>
      <PageHeader title="Growth" />
    <Card>
      <CardHeader>
        <CardTitle>{noMandate ? "Growth isn't set up yet" : "Set your business time zone"}</CardTitle>
        <CardDescription>
          {noMandate
            ? "Optional. Tell us what you want more of and what you can spend, and Peakhour will plan and report here. You can create ad campaigns yourself without it."
            : "Your figures cover whole days on your own clock. Set the time zone in Autonomy settings and this page will fill in."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link href={noMandate ? `${GROWTH_HOME}/start` : "/dashboard/settings/autonomy"}>{noMandate ? "Set up Growth" : "Open Autonomy"}</Link>
        </Button>
      </CardContent>
    </Card>
    {noMandate ? <MetaQuickStart /> : null}
    </PageShell>
  );
}
