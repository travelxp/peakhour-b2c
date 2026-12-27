"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { createComposerStore } from "@/lib/wa-inbox-reply";
import { ConversationsPane } from "@/components/inbox/conversations-pane";
import { SCOPE_LABEL, offersAllStores, openAddress, scopeFromParam, type InboxScope } from "@/lib/inbox-all-stores";
import { threadFromParam } from "@/lib/inbox-view";
import { selectedThreadParam } from "@/lib/inbox-routes";

// the all-stores scope loads on demand
const AllStoresPane = dynamic(() => import("@/components/inbox/all-stores-pane").then((mod) => mod.AllStoresPane));

/**
 * The page body of Inbox › Conversations: the selected conversation lives in the address (`?item=`, or `?thread=` from an alert email),
 * the composer store lives for the page's life (a draft survives switching conversations), and "All my stores" is offered only to someone
 * with more than one store.
 */
export function ConversationsBody() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { org, orgs, businesses } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role ?? null;
  // ★ONE STORE FOR THE PAGE'S LIFE: a draft, its key, its last warning and its in-flight flag per thread, kept across switching threads.
  const [composerStore] = useState(createComposerStore);
  const selected = threadFromParam(selectedThreadParam((k) => params.get(k)));

  function onSelect(threadId: string | null) {
    const search = new URLSearchParams(params.toString());
    search.delete("thread");
    if (threadId) search.set("item", threadId);
    else search.delete("item");
    router.replace(`${pathname}?${search.toString()}`, { scroll: false });
  }

  // "All my stores" (I3f): a read-only list across the person's stores. The scope is in the address (`?scope=all`); opening a row switches
  // the session to that store (see AllStoresPane), drops the scope and names the thread, so the address always describes the pinned store.
  const scope: InboxScope = offersAllStores(businesses.length) ? scopeFromParam(params.get("scope")) : "store";
  function selectScope(next: InboxScope) {
    const search = new URLSearchParams(params.toString());
    if (next === "all") search.set("scope", "all");
    else search.delete("scope");
    router.replace(`${pathname}?${search.toString()}`, { scroll: false });
  }
  function openFromAllStores(threadId: string) {
    router.replace(openAddress(pathname, params.toString(), threadId), { scroll: false });
  }

  return (
    <>
      {offersAllStores(businesses.length) && (
        <div className="mb-3 flex items-center gap-1.5" role="group" aria-label="Stores">
          {(["store", "all"] as const).map((v) => (
            <Button key={v} size="xs" variant={scope === v ? "secondary" : "ghost"} aria-pressed={scope === v} onClick={() => selectScope(v)}>
              {SCOPE_LABEL[v]}
            </Button>
          ))}
        </div>
      )}
      {scope === "all" ? (
        <AllStoresPane onOpen={openFromAllStores} />
      ) : (
        <ConversationsPane role={role} selected={selected} onSelect={onSelect} composerStore={composerStore} />
      )}
    </>
  );
}
