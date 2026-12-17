"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CreateWorkspace } from "@/components/content/create/create-workspace";
import { CONTENT_HOME, CONTENT_NEEDS_OK } from "@/lib/content-nav";

/**
 * Content > Create: write the post once, repurpose it for other channels (each priced first), and schedule or publish each version at its own time.
 * `?text=` seeds the box (a Plan idea or a Studio idea passes its words), `?label=` names where it came from, `?batch=` opens a saved draft.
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
  const router = useRouter();
  const path = usePathname();
  const text = params?.get("text") ?? "";
  const label = params?.get("label") ?? undefined;
  const batch = params?.get("batch") ?? null;
  // the draft's id lives in the address so a reload or a shared link comes back to it; the page keeps its own state, so this replaces without a navigation
  // the other parameters (`text`, `label`, a campaign's own) stay as they were: only `batch` is added or taken off
  const onBatch = (id: string | null) => {
    const next = new URLSearchParams(params?.toString() ?? "");
    if (id) next.set("batch", id);
    else next.delete("batch");
    const query = next.toString();
    router.replace(query ? `${path}?${query}` : path, { scroll: false });
  };
  return (
    <PageShell width="wide">
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader title="Create" description="Write once, then repurpose it for the channels where it will do well. Every version has its own words and its own time." />
      <CreateWorkspace seedText={text} seedLabel={label} batchParam={batch} onBatch={onBatch} />
      <p className="text-sm text-muted-foreground">
        Drafts Peakhour wrote are in <Link href={CONTENT_NEEDS_OK} className="font-medium text-foreground underline underline-offset-4">Needs your OK</Link>. Web pages are made in{" "}
        <Link href="/dashboard/website/pages" className="font-medium text-foreground underline underline-offset-4">Web pages</Link>.
      </p>
    </PageShell>
  );
}
