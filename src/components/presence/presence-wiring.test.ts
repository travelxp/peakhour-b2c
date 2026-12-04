import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * How the Presence screens are wired (PE-EC), pinned as text because b2c vitest renders nothing. Source is read and flattened (JSX wraps).
 * Each case fails on the earlier shape: a hard-coded connect path, the empty-figures check placed after the setup messages, a default read
 * from the head of a list, panels read before the capabilities settle, review cards drawn for a network without reviews.
 */
const SRC = resolve(__dirname, "..", "..");
const flat = (rel: string) => readFileSync(join(SRC, rel), "utf8").replace(/\s+/g, " ");
const raw = (rel: string) => readFileSync(join(SRC, rel), "utf8");

describe("the connect card", () => {
  const card = flat("components/presence/network-connect-card.tsx");
  it("sends the merchant to the page the network's own declaration names, never a typed path", () => {
    expect(card).toContain("<Link href={network.connectHref}>");
    expect(card).not.toContain("/dashboard/integrations");
  });
});

describe("the insights panel", () => {
  const src = raw("components/presence/insights-panel.tsx");
  it("checks that the network draws insights right after the listing read, before any setup message", () => {
    const gate = src.indexOf("if (!drawsInsights(entry ?? { capabilities: capsFallback })) return null;");
    const message = src.indexOf("const message = setupMessage(");
    const failed = src.indexOf("<Failed what=\"your figures\" onRetry={() => listingQ.refetch()}");
    expect(gate).toBeGreaterThan(-1);
    expect(failed).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(failed);
    expect(gate).toBeLessThan(message);
    // and before the insights read is waited on or charted
    expect(gate).toBeLessThan(src.indexOf("const view = fetchView({\n    hasData: !!insightsQ.data"));
  });
  it("reads the entry once", () => {
    expect(src.match(/primaryEntry\(listingQ\.data\)/g)).toHaveLength(1);
  });
  it("keeps the old figures only across a change of days", () => {
    expect(flat("components/presence/insights-panel.tsx")).toContain("keepInsightsWhileLoading(prevQuery?.queryKey");
    expect(src).not.toContain("keepPreviousData");
  });
});

describe("the Presence scope and frame", () => {
  const scope = flat("hooks/use-presence-scope.ts");
  const frame = flat("components/presence/presence-frame.tsx");
  it("reads no panel before the capabilities and the connection statuses have settled", () => {
    expect(scope).toContain("const baseReady = !capsQ.isPending && statusQs.every((q) => !q.isPending);");
    expect(scope).toContain("const panelsReady = baseReady &&");
    expect(scope).toContain("useListingQuery(undefined, panelNetwork, panelsReady)");
    // the page body is drawn only once the scope is ready
    expect(frame).toContain("!scope.panelsReady ? (");
    expect(frame.indexOf("!scope.panelsReady ? (")).toBeLessThan(frame.indexOf("children(scope)"));
  });
  it("takes the default network from the connections, never the head of a sorted list", () => {
    expect(scope).not.toContain("networks[0]");
    expect(scope).toContain("networkSwitcher(connected, chosenNetwork, defaultQ.data?.connection?.network)");
    expect(scope).not.toContain("isDefault ? undefined");
  });
  it("draws the listing, edit and review cards only for the network the pages read, called with the network itself (PE-16)", () => {
    expect(scope).toContain("reviewsOn: drawsReviews(aboutNetwork)");
    expect(scope).toContain("const listingOn = drawsListing(aboutNetwork);");
    expect(scope).toContain("editOn: listingOn && aboutNetwork?.capabilities.edit !== false");
    // the network judged is the network read
    expect(scope).toContain("const panelNetwork = aboutNetwork?.network;");
    const hooks = flat("hooks/use-presence-edit.ts");
    expect(hooks).toContain('presenceEditKeys.offers(listingId ?? "", network ?? "")');
    expect(hooks).toContain('presenceEditKeys.categories(listingId ?? "", network ?? "", q)');
  });
  it("keeps the network and listing in the address, and clears the listing when the network changes", () => {
    expect(scope).toContain('params?.get("network")');
    expect(scope).toContain('params?.get("location")');
    expect(scope).toContain("chooseNetwork: (value: string) => setParams({ network: value, location: undefined })");
  });
  it("says a status read that failed, and offers connected networks only", () => {
    expect(scope).toContain("unreadableNetworks(networks, statusQs)");
    expect(frame).toContain("<UnreadableNote networks={unreadable} />");
    expect(frame).toContain("networks.map((n) => <NetworkConnectCard");
    expect(scope).toContain("connectedNetworks(networks, statusOf)");
  });
  it("each page draws its panels for what the network declares, keyed by place and network", () => {
    const listing = flat("components/presence/listing-page.tsx");
    expect(listing).toContain("scope.editOn ? (");
    expect(listing).toContain("scope.photosOn ? (");
    for (const [card, key] of [["PostsCard", "posts"], ["ServicesCard", "services"], ["DetailsCard", "details"], ["LinksCard", "links"]]) {
      expect(listing).toContain(`<${card} key={\`${key}|\${key}\`}`);
    }
    const reviews = flat("components/presence/reviews-page.tsx");
    expect(reviews).toContain("<ReviewKitCard location={scope.panelLocation} network={scope.panelNetwork} hideUnlessReady={!scope.listingOn} />");
  });
  it("a business with several places can see every place side by side, and pick one", () => {
    const reviews = flat("components/presence/reviews-page.tsx");
    expect(reviews).toContain("<ReviewPlacesCard");
    expect(reviews).toContain("onPick={(place) => scope.chooseLocation(place)}");
  });
});

describe("the review kit and the edit queries carry the network", () => {
  it("the hook, the api call and the cache key", () => {
    const hook = flat("hooks/use-review-kit.ts");
    expect(hook).toContain("[...REVIEW_KIT_QUERY_KEY, location ?? null, network ?? null]");
    expect(hook).toContain("presenceApi.reviewKit(location, network)");
    expect(flat("lib/api/presence.ts")).toContain("presenceQuery({ location, network })");
  });
  it("offers and categories are keyed by the network too", () => {
    const hooks = flat("hooks/use-presence-edit.ts");
    expect(hooks).toContain('presenceEditKeys.offers(listingId ?? "", network ?? "")');
    expect(hooks).toContain('presenceEditKeys.categories(listingId ?? "", network ?? "", q)');
  });
});

describe("the one publishing status (GBP Issue 1)", () => {
  it("is drawn once on the Listing page, above every panel it speaks for, and once on Requests", () => {
    const listing = flat("components/presence/listing-page.tsx");
    expect(listing.match(/<PublishingStatus /g)).toHaveLength(1);
    expect(listing).toContain("{scope.editOn || scope.photosOn ? <PublishingStatus location={location} network={network} /> : null}");
    for (const panel of ["<ListingPanel", "<EditListingCard", "<PhotosCard", "<PostsCard", "<ServicesCard", "<DetailsCard", "<LinksCard"]) {
      expect(listing.indexOf("<PublishingStatus "), panel).toBeLessThan(listing.indexOf(panel));
    }
    expect(flat("components/presence/requests-page.tsx").match(/<PublishingStatus /g)).toHaveLength(1);
  });
  it("no panel says it again: the per-panel switch-off notice is not rendered anywhere", () => {
    for (const f of ["components/presence/edit/edit-listing-card.tsx", "components/presence/edit/extra-panel.tsx", "components/presence/edit/photos-card.tsx"]) {
      const s = flat(f);
      expect(s, f).not.toContain("writes.notice}");
      expect(s, f).not.toContain("writesNote(");
      expect(s, f).not.toContain("switchNote");
    }
  });
  it("reads the listing and capabilities the edit card reads, and every word comes from publishingBanner", () => {
    const s = flat("components/presence/publishing-status.tsx");
    expect(s).toContain("useListingQuery(location, network)");
    expect(s).toContain("publishingBanner(entry, caps.data.can)");
    expect(s).not.toContain('role="status"');
  });
  it("the Requests page reads the same changes the edit card reads (one query key), and says every stage through requestStatus", () => {
    const s = flat("components/presence/requests-page.tsx");
    expect(s).toContain("useListingChanges(listingQ.data?.listing?.id)");
    expect(s).toContain("requestStatus(c, entry.label, caps.data.can, entry.publishing ?? null");
    // sending anything to the network is confirmed first
    expect(s).toContain('confirmLabel="Approve and send"');
  });
  it("the prepared notice reads held from the same publishing answer as the status", () => {
    expect(flat("components/presence/edit/edit-listing-card.tsx")).toContain("preparedWords(r.notChecked.length, cap!, primaryEntry(listingQ.data)?.publishing)");
  });
});

describe("the question 'Is this your business?' (GBP L14)", () => {
  const frame = flat("components/presence/presence-frame.tsx");
  it("is drawn once per network, on Home, from the same read as the connect card", () => {
    expect(frame.match(/<NameAskPanel /g)).toHaveLength(1);
    expect(frame).toContain("<NameAskPanel key={n.network} network={n} />");
    expect(flat("hooks/use-presence-scope.ts")).toContain("useNameAsk(aboutNetwork)");
    expect(flat("components/presence/name-ask-panel.tsx")).toContain("id={ask.anchor}");
    // no network is named in the panel
    expect(flat("components/presence/name-ask-panel.tsx")).not.toMatch(/Google/);
  });
  it("the sections keep no status of their own: no card draws a request's stage or buttons", () => {
    for (const f of ["edit-listing-card", "extra-panel", "photos-card"]) {
      const s = flat(`components/presence/edit/${f}.tsx`);
      expect(s, f).not.toMatch(/statusWords|cardActions|m\.approve|m\.undo/);
    }
  });
});
