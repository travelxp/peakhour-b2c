"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ADS_CHANNEL_PARAM } from "../ads-channels";

/**
 * NC-1: the ONE reading of `?new=1` for the Meta, X and Google panels, and the one writer of their URL.
 *
 * - `requested` is true on arrival with `?new=1` AND each time `new=1` appears while the panel is already mounted (the header's New
 *   campaign button pointing at the channel on screen): a rising edge, adjusted during render. The panel opens its form, then calls
 *   `consume()`. A later account switch never reopens it.
 * - `new` is stripped from the URL once the hub has pinned this channel (`isActiveChannel`).
 * - `replaceSearch` is the ONLY way a panel writes the URL. Writes made in the same tick (the strip and an account pin) build on
 *   each other instead of each starting from the same stale params, so neither is lost.
 */
export function useNewCampaignRequest(channelKey: string) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const paramsKey = params.toString();
  const isActiveChannel = params.get(ADS_CHANNEL_PARAM) === channelKey;

  const written = useRef<string | null>(null);
  useEffect(() => {
    written.current = null;
  }, [paramsKey]);
  const replaceSearch = useCallback(
    (mutate: (search: URLSearchParams) => void) => {
      const search = new URLSearchParams(written.current ?? paramsKey);
      mutate(search);
      written.current = search.toString();
      router.replace(`${pathname}?${written.current}`, { scroll: false });
    },
    [paramsKey, pathname, router],
  );

  const urlWantsNew = params.get("new") === "1";
  const [seenNew, setSeenNew] = useState(urlWantsNew);
  // Only a request for THIS channel: a panel still mounted for a beat after a switch never takes another channel's request.
  const [requested, setRequested] = useState(urlWantsNew && isActiveChannel);
  if (urlWantsNew !== seenNew) {
    setSeenNew(urlWantsNew);
    if (urlWantsNew && isActiveChannel) setRequested(true);
  }
  const consume = useCallback(() => setRequested(false), []);

  useEffect(() => {
    if (urlWantsNew && isActiveChannel) replaceSearch((s) => s.delete("new"));
  }, [urlWantsNew, isActiveChannel, replaceSearch]);

  return { requested, consume, params, isActiveChannel, replaceSearch };
}
