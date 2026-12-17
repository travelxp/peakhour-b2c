"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { UnifiedComposer } from "@/components/content/unified-composer";
import { CONTENT_HOME, CONTENT_NEEDS_OK } from "@/lib/content-nav";

/**
 * Content > Create (template T4, the one composer): write once, channel fit pre-ticks where it should go, preview per channel,
 * and Schedule asks first. `?text=` seeds the box (a Plan idea or a Studio idea passes its words) and `?label=` names where it came from. `?channel=<key>` ticks that channel (a channel page's New post and Reuse).
 */
export default function ContentCreatePage() {
  return (
    <Suspense fallback={null}>
      <Create />
    </Suspense>
  );
}

function Create() {
  const params = useSearchParams();
  const text = params?.get("text") ?? "";
  const label = params?.get("label") ?? undefined;
  const channel = params?.get("channel") ?? undefined;
  return (
    <PageShell width="wide">
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader title="Create" description="Write once. Channel fit picks the channels where this post will do well, and you can change its pick." />
      <UnifiedComposer seedText={text} seedLabel={label} seedChannel={channel} />
      <p className="text-sm text-muted-foreground">
        Drafts Peakhour wrote are in <Link href={CONTENT_NEEDS_OK} className="font-medium text-foreground underline underline-offset-4">Needs your OK</Link>. Web pages are made in{" "}
        <Link href="/dashboard/website/pages" className="font-medium text-foreground underline underline-offset-4">Web pages</Link>.
      </p>
    </PageShell>
  );
}
