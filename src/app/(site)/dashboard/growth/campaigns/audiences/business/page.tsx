"use client";

import Link from "next/link";
import { AudienceProfilePanel } from "@/components/audience/audience-profile-panel";
import { WhatWeveLearned } from "@/components/audience/what-weve-learned";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { BusinessCategoryCard } from "@/components/growth-v2/business-category-card";

/**
 * Your business (G2, redesigned in GR): what Peakhour believes about you. It plans ads and picks people from this, so correct anything that is wrong.
 *
 * ★NOT AN ADS SCREEN. The profile is channel-neutral (the same understanding decides who a LinkedIn and an X campaign target, and Content, Support and
 * Commerce read it), and correcting it is the point: a correction is a `stated` fact that outranks anything inferred.
 * ★WHAT NEEDS YOU COMES FIRST (a clash settled in one press, a gap filled in one), then the kind of business, then the facts in two groups, each
 * saying how we know it. Nothing the old page held is dropped.
 * No new api: `GET /profile`, `PATCH /profile`, `POST /profile/refresh` as before.
 */
export default function YourBusinessPage() {
  return (
    <PageShell width="standard">
      <Link href="/dashboard/growth/campaigns/audiences" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        ‹ Audiences
      </Link>
      <PageHeader title="Your business" description="What Peakhour believes about you. It plans ads and picks people from this, so correct anything that is wrong." />
      {/* FR: the category decides the playbook and the goals offered, so a wrong guess is corrected here. */}
      <AudienceProfilePanel afterNeeds={<BusinessCategoryCard />} />
      <WhatWeveLearned />
    </PageShell>
  );
}
