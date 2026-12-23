/**
 * CAMPSET: the Changes list is fetched with the ad account (Peakhour reads the channel's own manager into it), so two readers of one campaign must not share a cache entry unless they send the same
 * request. Before this, ExtraRow (no account) and the screen (account) used ONE key: whichever fetched first filled the cache for both and the other was never fetched while the data was fresh.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

const { changes } = vi.hoisted(() => ({ changes: vi.fn(async (_c: string, _id: string, _account?: string) => ({ entries: [], more: false })) }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({ ...(await orig<typeof import("@/lib/api/campaign-edit")>()), campaignEditApi: { changes } }));

import { changesQuery } from "./campaign-edit-screen";

beforeEach(() => changes.mockClear());

describe("changesQuery", () => {
  it("a reader without the account first does not satisfy the screen's read with it: the main query's request carries the account", async () => {
    const qc = new QueryClient();
    await qc.fetchQuery(changesQuery("meta", "c1", undefined)); // an ExtraRow mounted first, no account
    await qc.fetchQuery(changesQuery("meta", "c1", "act_1")); // then the main screen
    expect(changes.mock.calls).toEqual([["meta", "c1", undefined], ["meta", "c1", "act_1"]]);
  });
  it("two readers that send the same account share one request (one entry)", async () => {
    const qc = new QueryClient();
    await qc.fetchQuery(changesQuery("meta", "c1", "act_1"));
    await qc.fetchQuery(changesQuery("meta", "c1", "act_1"));
    expect(changes).toHaveBeenCalledTimes(1);
  });
  it("the key still starts with the shared prefix, so every invalidation by prefix reaches it", () => {
    expect(changesQuery("google", "c2", "1234").queryKey.slice(0, 3)).toEqual(["growth-campaign-changes", "google", "c2"]);
  });
});
