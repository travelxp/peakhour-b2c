"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { metaContentApi } from "@/lib/api/meta-content";
import { useAuth } from "@/providers/auth-provider";
import type { PickedValue } from "@/lib/channel-settings-spec";
import { META_POST_ID } from "@/lib/boost-link";
import { PlanRow } from "./ui-bits";
import { ChoiceSelect, type Choice } from "./setting-editors/parts";

export { META_POST_ID } from "@/lib/boost-link";

const clip = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n)}...` : t);

export interface MetaPostChoices {
  items: Choice[];
  isPending: boolean;
  /** True when a list could not be read, so only the other one (or none) is shown. */
  isError: boolean;
  /** Whether the business has the Page / Instagram account Meta ads run as. */
  hasPage: boolean;
  hasInstagram: boolean;
}

/**
 * The Facebook Page posts and Instagram posts a person can boost, from the Page and Instagram account saved for THIS business (the api scopes both to the session's
 * organisation and business and refuses any other id). The Page posts come from the ads route the old Promote panel read; the Instagram posts from Content.
 */
export function useMetaPostChoices({ facebook, instagram }: { facebook: boolean; instagram: boolean }): MetaPostChoices {
  // (`facebook` and `instagram` say which lists are wanted; with neither, nothing is read.)
  const { business } = useAuth();
  const scope = business?._id;
  const pages = useQuery({ queryKey: ["growth-plan-meta-pages", scope], enabled: !!scope && (facebook || instagram), staleTime: 60_000, retry: false, queryFn: () => metaAdsApi.listPages() });
  const pageId = pages.data?.savedPageId ?? undefined;
  const igId = pages.data?.savedInstagramId ?? undefined;
  const fb = useQuery({ queryKey: ["growth-plan-meta-page-posts", scope, pageId], enabled: !!scope && facebook && !!pageId, staleTime: 60_000, retry: false, queryFn: () => metaAdsApi.listPagePosts(pageId!) });
  const ig = useQuery({ queryKey: ["growth-plan-meta-ig-media", scope, igId], enabled: !!scope && instagram && !!igId, staleTime: 60_000, retry: false, queryFn: () => metaContentApi.igMedia(igId!, 25) });
  const items: Choice[] = [
    ...(facebook ? (fb.data?.posts ?? []).map((p) => ({ value: p.id, label: `Facebook: ${clip(p.message?.trim() || "A post with no text")}` })) : []),
    ...(instagram ? (ig.data?.media ?? []).map((m) => ({ value: m.id, label: `Instagram: ${clip(m.caption?.trim() || "A post with no caption")}` })) : []),
  ];
  const pending = pages.isPending || (facebook && !!pageId && fb.isPending) || (instagram && !!igId && ig.isPending);
  return { items, isPending: !!scope && (facebook || instagram) && pending, isError: pages.isError || (facebook && fb.isError) || (instagram && ig.isError), hasPage: !!pageId, hasInstagram: !!igId };
}

/** The picker alone (no row around it): the plan's row and the channel settings both use it. */
export function MetaPostSelect({ value, onChange, facebook, instagram, disabled }: { value?: PickedValue; onChange: (v: PickedValue) => void; facebook: boolean; instagram: boolean; disabled?: boolean }) {
  const posts = useMetaPostChoices({ facebook, instagram });
  const known = !value || posts.items.some((i) => i.value === value.id);
  const items = known ? posts.items : [...posts.items, { value: value.id, label: value.label ?? value.id }];
  if (posts.isPending) return <span className="block h-9 w-72 animate-pulse rounded-md bg-muted" aria-hidden />;
  if (items.length === 0) {
    return <span className="block">{posts.isError ? "We could not list your posts just now. Try again in a moment." : !posts.hasPage && facebook ? "Choose your Facebook Page in Connected accounts to see its posts." : !posts.hasInstagram && instagram && !facebook ? "Connect your Instagram account in Connected accounts to see its posts." : "No posts were found to boost."}</span>;
  }
  return <ChoiceSelect label="Facebook or Instagram post" items={items} value={value?.id ?? null} placeholder="Choose a post" disabled={disabled} onChange={(v) => onChange({ id: v, label: items.find((i) => i.value === v)?.label.slice(0, 200) })} />;
}

/**
 * Picks the Facebook or Instagram post to put money behind (the "Boost a post" goal). The choice is the plan's Instagram and Facebook setting `boost_post`: Start builds the ad
 * from that post as it already stands (its likes and comments stay), paused first and then switched on like every other plan.
 */
export function MetaPostRow({ value, onChange, facebook, instagram, disabled }: { value?: PickedValue; onChange: (v: PickedValue | undefined) => void; facebook: boolean; instagram: boolean; disabled?: boolean }) {
  const bad = !!value && !META_POST_ID.test(value.id);
  return (
    <PlanRow
      title="The Facebook or Instagram post to put money behind"
      note={<span className="block space-y-1">
        <MetaPostSelect value={value} onChange={onChange} facebook={facebook} instagram={instagram} disabled={disabled} />
        <span className="block">{bad ? "That is not a Facebook or Instagram post Peakhour can boost. Choose one from the list." : "The ad is this post, as it already stands, with its likes and comments. Without one, the plan builds the ad from your approved ads."}</span>
      </span>}
      action={value ? <Button aria-label="Use approved ads instead of a post" disabled={disabled} onClick={() => onChange(undefined)}>Clear</Button> : undefined}
    />
  );
}
