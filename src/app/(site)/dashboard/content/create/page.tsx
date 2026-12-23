"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CreateWorkspace } from "@/components/content/create/create-workspace";
import { DraftLink } from "@/components/content/create/draft-link";
import { TikTokStep } from "@/components/content/create/tiktok-step";
import { CONTENT_HOME, CONTENT_NEEDS_OK } from "@/lib/content-nav";
import { contentCreate } from "@/lib/api/content-create";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { toast } from "sonner";

/**
 * Content > Create: write the post once, repurpose it for other channels (each priced first), and schedule or publish each version at its own time.
 * `?text=` seeds the box (a Plan idea or a Studio idea passes its words), `?label=` names where it came from, `?photo=` is a Drive file's public link to attach (Drive's "Use in a post"), `?batch=` opens a saved draft, `?draft=` a draft that has no Create batch (see `DraftLink`), `?drafts=1` the Drafts list.
 * `?idea=<id>` (the Strategist's "Use it elsewhere" > Make a post from it) ties the draft to that content idea: one open draft per idea, so an idea that has one opens it. Plan's Write it rows are Studio ideas and carry no `idea=`.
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
  // a composer's saved post opened through `?draft=`: its words start the page (the address is rewritten, so they live here)
  const [seeded, setSeeded] = useState<{ id: string; text: string; label: string } | null>(null);
  const draftParam = params?.get("draft") ?? null;
  const batch = params?.get("batch") ?? null;
  // ★The seed belongs to ONE draft and to a page with no batch: another `?draft=` or any opened batch ends it (a seed that outlived either would fill the page that replaced it)
  const seedLive = seeded && !batch && (!draftParam || draftParam === seeded.id) ? seeded : null;
  if (seeded && !seedLive) setSeeded(null); // adjusted while rendering: an ended seed is forgotten, not kept to come back
  const text = seedLive?.text ?? params?.get("text") ?? "";
  const label = seedLive?.label ?? params?.get("label") ?? undefined;
  // Drive's "Use in a post": the file's public link, attached to the post from the start. Anything but an https link is ignored.
  const photoParam = params?.get("photo") ?? null;
  const photo = photoParam && /^https:\/\//i.test(photoParam) ? photoParam : null;
  const channel = params?.get("channel") ?? null;
  // `?idea=<id>`: the content idea this post is written for (from the Strategist, not Plan). An idea with a draft opens THAT draft (one open draft per idea); with none, the page starts as usual and the draft, once saved, is tied to the idea.
  const ideaParam = params?.get("idea") ?? null;
  const ideaId = ideaParam && /^[0-9a-f]{24}$/i.test(ideaParam) ? ideaParam : null;
  // `?drafts=1` opens the Drafts list (the Needs your OK "Your drafts" tile links there)
  const draftsOpen = params?.get("drafts") === "1";
  const setDrafts = (open: boolean) => {
    const next = new URLSearchParams(params?.toString() ?? "");
    if (open) next.set("drafts", "1");
    else next.delete("drafts");
    const query = next.toString();
    router.replace(query ? `${path}?${query}` : path, { scroll: false });
  };
  const item = params?.get("item") ?? null;
  const { business } = useAuth();
  const gate = !!ideaId && !batch && !draftParam;
  // ★THE LOOKUP IS READ ONCE, WHEN THE PAGE OPENS: `gcTime: 0` (no cached answer of an earlier visit is ever used), `isFetchedAfterMount` (only an answer fetched after THIS mount counts), no refetch on focus or reconnect.
  // A later change (another tab made a draft meanwhile) is the create's own `existing` answer, which saves the typed words as a separate draft: a refetch never unmounts a workspace that is showing.
  const existing = useQuery({ queryKey: ["content-create-idea-draft", business?._id ?? null, ideaId], enabled: gate, gcTime: 0, staleTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, queryFn: () => contentCreate.forIdea(ideaId!) });
  type Looked = { idea: string; id: string | null; failed: boolean; conflict: string | null };
  const lookedOf = (r: { data?: { id: string | null } | undefined; error: unknown; isError: boolean }, idea: string): Looked => {
    const conflict = r.error instanceof ApiError && r.error.status === 409 ? r.error.message : null;
    return { idea, id: r.isError ? null : (r.data?.id ?? null), failed: r.isError && !conflict, conflict };
  };
  const [first, setFirst] = useState<Looked | null>(null);
  useEffect(() => {
    if (!gate || !ideaId || !existing.isFetchedAfterMount || existing.isFetching || first?.idea === ideaId) return;
    if (existing.isSuccess || existing.isError) setFirst(lookedOf(existing, ideaId));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lookedOf reads only its arguments
  }, [gate, ideaId, existing.isFetchedAfterMount, existing.isFetching, existing.isSuccess, existing.isError, first]);
  // the FIRST answer for THIS idea decides; any later one is ignored
  const mine = first && first.idea === ideaId ? first : null;
  const existingId = mine?.id ?? null;
  const openedFor = useRef<string | null>(null);
  // ★A lookup that FAILED (not the 409 below, which has its own sentence) is not "no draft": the page says so and offers a retry, so a second draft is never made on a guess. Same gate as `lookingUp`.
  const lookupFailed = gate && !!mine?.failed;
  // ★held until the first answer is in (and while the found draft's address lands), so the box is never typed into and saved as a second draft; once the workspace shows, nothing here unmounts it
  const lookingUp = gate && (!mine || !!existingId);
  // ★THE IDEA'S DRAFT IS SOMEONE ELSE'S (409 "<Name> is writing this idea."): the api's own sentence, once, in the page's usual toast, and the page opens UNTIED (no `ideaId` to the workspace), so the words typed here
  // save as a draft of their own: nothing is thrown away and nothing is written into theirs.
  const conflict = mine?.conflict ?? null;
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (conflict && told.current !== ideaId) {
      told.current = ideaId;
      toast.error(conflict);
    }
  }, [conflict, ideaId]);
  useEffect(() => {
    // the idea already has an open draft: open it (once per idea), replacing the seed, never a second draft
    if (existingId && !batch && openedFor.current !== existingId) {
      openedFor.current = existingId;
      const next = new URLSearchParams(params?.toString() ?? "");
      next.set("batch", existingId);
      router.replace(`${path}?${next.toString()}`, { scroll: false });
    }
  }, [existingId, batch, params, path, router]);
  // the draft's id lives in the address so a reload or a shared link comes back to it; the page keeps its own state, so this replaces without a navigation
  // the other parameters (`text`, `label`, a campaign's own) stay as they were: only `batch` is added or taken off
  const onBatch = (id: string | null, opts?: { keepDrafts?: boolean }) => {
    // another draft or a new post: the words of a draft opened through `?draft=` are not this page's any more
    setSeeded(null);
    const next = new URLSearchParams(params?.toString() ?? "");
    if (id) {
      next.set("batch", id);
      // the session made (or opened) the idea's draft itself: the lookup must not open it again
      if (ideaId) openedFor.current = id;
    } else {
      next.delete("batch");
      // ★leaving the draft (Write another post, a new post, a deleted draft, a business switch) ends the idea's hold on the page: its words and label are not the next post's
      next.delete("idea");
      next.delete("text");
      next.delete("label");
      next.delete("photo");
    }
    // opening or leaving a draft leaves the list
    if (!opts?.keepDrafts) next.delete("drafts");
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
      {draftParam ? (
        <DraftLink
          id={draftParam}
          onBatch={(id) => { const q = new URLSearchParams(params?.toString() ?? ""); q.delete("draft"); q.set("batch", id); router.replace(`${path}?${q.toString()}`, { scroll: false }); }}
          onSeed={(d) => { setSeeded({ id: draftParam, text: d.text, label: `your saved draft${d.title ? ` “${d.title.slice(0, 60)}”` : ""}` }); const q = new URLSearchParams(params?.toString() ?? ""); q.delete("draft"); if (d.channel) q.set("channel", d.channel); const qs = q.toString(); router.replace(qs ? `${path}?${qs}` : path, { scroll: false }); }}
          onGo={(href) => router.replace(href)}
        />
      ) : lookupFailed ? (
        <ErrorState what="this idea's draft" reason="Peakhour could not check whether this idea already has a draft, so nothing was started." onRetry={() => void existing.refetch().then((r) => { if (ideaId) setFirst(lookedOf(r, ideaId)); })} />
      ) : lookingUp ? (
        <LoadingState shape="list" label="Opening your draft" />
      ) : (
        <CreateWorkspace seedText={text} seedPhoto={photo} seedLabel={label} batchParam={batch} onBatch={onBatch} channel={channel} ideaId={conflict ? null : ideaId} draftsOpen={draftsOpen} onDrafts={setDrafts} />
      )}
      <TikTokStep channel={channel} item={item} onItem={(id) => setTikTok(id ? { item: id } : {})} onNew={() => setTikTok({ channel: "tiktok" })} />
      <p className="text-sm text-muted-foreground">
        Drafts Peakhour wrote are in <Link href={CONTENT_NEEDS_OK} className="font-medium text-foreground underline underline-offset-4">Needs your OK</Link>. Web pages are made in{" "}
        <Link href="/dashboard/website/pages" className="font-medium text-foreground underline underline-offset-4">Web pages</Link>.
      </p>
    </PageShell>
  );
}
