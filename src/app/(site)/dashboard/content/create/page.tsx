"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CreateWorkspace } from "@/components/content/create/create-workspace";
import { TikTokStep } from "@/components/content/create/tiktok-step";
import { CONTENT_HOME, CONTENT_NEEDS_OK } from "@/lib/content-nav";

/**
 * Content > Create: write the post once, repurpose it for other channels (each priced first), and schedule or publish each version at its own time.
 * `?text=` seeds the box (a Plan idea or a Studio idea passes its words), `?label=` names where it came from, `?photo=` is a Drive file's public link to attach (Drive's "Use in a post"), `?batch=` opens a saved draft.
 * `?channel=<key>` (a channel page's New post or Reuse) starts with that channel as the original's channel. TikTok has its own step, which opens over Create: `?channel=tiktok`
 * for a new post, `?item=<id>` for the choices of a saved one (see `TikTokStep`).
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
  // Drive's "Use in a post": the file's public link, attached to the post from the start. Anything but an https link is ignored.
  const photoParam = params?.get("photo") ?? null;
  const photo = photoParam && /^https:\/\//i.test(photoParam) ? photoParam : null;
  const batch = params?.get("batch") ?? null;
  const channel = params?.get("channel") ?? null;
  const item = params?.get("item") ?? null;
  // the draft's id lives in the address so a reload or a shared link comes back to it; the page keeps its own state, so this replaces without a navigation
  // the other parameters (`text`, `label`, a campaign's own) stay as they were: only `batch` is added or taken off
  const onBatch = (id: string | null) => {
    const next = new URLSearchParams(params?.toString() ?? "");
    if (id) next.set("batch", id);
    else next.delete("batch");
    const query = next.toString();
    router.replace(query ? `${path}?${query}` : path, { scroll: false });
  };
  // the TikTok step lives in the address too, so a reload or a shared link comes back to it
  const setTikTok = (next: { channel?: string; item?: string }) => {
    const q = new URLSearchParams(params?.toString() ?? "");
    q.delete("channel");
    q.delete("item");
    if (next.channel) q.set("channel", next.channel);
    if (next.item) q.set("item", next.item);
    const query = q.toString();
    router.replace(query ? `${path}?${query}` : path, { scroll: false });
  };
  return (
    <PageShell width="wide">
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader title="Create" description="Write once, then repurpose it for the channels where it will do well. Every version has its own words and its own time." />
      <CreateWorkspace seedText={text} seedPhoto={photo} seedLabel={label} batchParam={batch} onBatch={onBatch} channel={channel} />
      <TikTokStep channel={channel} item={item} onItem={(id) => setTikTok(id ? { item: id } : {})} onNew={() => setTikTok({ channel: "tiktok" })} />
      <p className="text-sm text-muted-foreground">
        Drafts Peakhour wrote are in <Link href={CONTENT_NEEDS_OK} className="font-medium text-foreground underline underline-offset-4">Needs your OK</Link>. Web pages are made in{" "}
        <Link href="/dashboard/website/pages" className="font-medium text-foreground underline underline-offset-4">Web pages</Link>.
      </p>
    </PageShell>
  );
}
