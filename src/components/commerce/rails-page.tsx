"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { CommerceGate, ConnectStore, isNoStore } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { useAddRailFromSuggestion, useEndRailTest, usePublishRail, useRailPlacements, useRailSuggestions, useRails, useUnpublishRail } from "@/hooks/use-commerce-rails";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { howPicked, pageWords, percent, railFailure, themeBlockMissing, whereWords, type InstallPageKey, type PlacementsData, type RailRow, type RailTest, type RailTone, type RailsData } from "@/lib/api/commerce-rails";

export const READ_ONLY_NOTE = "Only an owner or admin can publish, switch off or add a Smart rail. You can look at everything here.";
export const NO_RAILS_TITLE = "No Smart rails yet";
/** The empty list says what the viewer can do next: add from a suggestion (owner/admin, when there is one), or ask an owner or admin. */
export function noRailsText(canDecide: boolean, hasSuggestions: boolean): string {
  const what = "A Smart rail is a shelf of products Peakhour keeps fresh on your store, like best sellers or bought together.";
  if (!canDecide) return `${what} None has been added yet. An owner or admin can add one.`;
  return hasSuggestions ? `${what} Add one from the suggestions below. It stays a draft until you publish it.` : `${what} Peakhour suggests rails once your store has the orders and views to base them on.`;
}
export const BUILD_NOTE = "To build a rail from scratch (your own rules, pinned products, a bought-together discount), open Peakhour in your Shopify admin and choose Smart rails.";

const TONE: Record<RailTone, StatusTone> = { success: "ok", info: "info", warning: "med" };
const PAGE_ORDER: InstallPageKey[] = ["index", "product", "collection", "cart"];

export function RailsPage() {
  return (
    <CommerceGate name="Smart rails">
      <StoreRequired what="Smart rails">
        <RailsBody />
      </StoreRequired>
    </CommerceGate>
  );
}

function RailsBody() {
  const { business } = useAuth();
  const store = useActiveStore();
  // ★a fresh body per business and store: an open confirm never outlives a switch
  return <RailsContent key={`${business?._id ?? ""}:${store.merchantId ?? ""}`} />;
}

function RailsContent() {
  const q = useRails();
  if (q.data === undefined) {
    if (q.isPending) return <LoadingState shape="split" label="Loading Smart rails" />;
    if (isNoStore(q.error)) return <ConnectStore what="Smart rails" />;
    return <ErrorState what="your Smart rails" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  }
  if (!q.data.supported) {
    return <EmptyState title="Smart rails are for Shopify stores" text="They are blocks Peakhour adds to your Shopify theme. This store is on another channel, so there is nothing to set up here." />;
  }
  return <Loaded data={q.data} />;
}

function Loaded({ data }: { data: RailsData }) {
  const access = useCommerceAccess();
  const canDecide = data.canDecide && access.canDecide;
  const suggestionsQ = useRailSuggestions();
  const suggestions = suggestionsQ.data?.suggestions ?? [];
  const placementsQ = useRailPlacements(data.rails.length > 0);
  // a failed theme read is "could not check", never an endless "Checking…"
  const placements: PlacementsData | undefined = placementsQ.isError ? { checked: false } : placementsQ.data;
  const missing = themeBlockMissing(data.rails, placements);
  const tests = data.rails.filter((r) => r.performance?.experiment);

  const live = data.rails.filter((r) => r.status.kind === "live").length;
  const sum = (pick: (r: RailRow) => number | undefined) => data.rails.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const days = data.rails.find((r) => r.performance)?.performance?.days ?? 30;
  const anyPerf = data.rails.some((r) => r.performance);

  return (
    <div className="flex flex-col gap-4">
      {!canDecide && <p role="note" data-slot="rails-read-only" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">{READ_ONLY_NOTE}</p>}
      <ThemeBanner show={missing} placements={placements} />
      {placementsQ.isError && <p role="status" className="text-sm text-muted-foreground">We could not check your theme just now, so the Where column may be incomplete.</p>}
      <TileGrid>
        <Tile label="Rails live" value={String(live)} source={`${data.rails.length} in all`} />
        <Tile label="Rail views" {...(anyPerf ? { value: sum((r) => r.performance?.impressions).toLocaleString(), source: `last ${days} days` } : { na: "Not counted yet" })} />
        <Tile label="Clicks" {...(anyPerf ? { value: sum((r) => r.performance?.clicks).toLocaleString(), source: `last ${days} days` } : { na: "Not counted yet" })} />
        <Tile label="Orders credited" {...(anyPerf ? { value: sum((r) => r.performance?.orders).toLocaleString(), source: `last ${days} days · the storefront's own count, not verified` } : { na: "Not counted yet" })} />
      </TileGrid>
      {tests.map((r) => <TestCard key={r.zoneId} rail={r} canDecide={canDecide} />)}
      <RailsTable rails={data.rails} placements={placements} canDecide={canDecide} hasSuggestions={suggestions.length > 0} />
      <Suggestions query={suggestionsQ} canDecide={canDecide} />
      <p className="text-sm text-muted-foreground" data-slot="rails-build-note">
        {BUILD_NOTE}
        {data.shopDomain && <> <a className="underline underline-offset-2" href={`https://${data.shopDomain}/admin/apps`} target="_blank" rel="noreferrer">Open your Shopify admin</a></>}
      </p>
    </div>
  );
}

/** A published rail has no block on the theme: nothing shows to shoppers until the merchant adds one, and the theme editor is where that happens. */
export function ThemeBanner({ show, placements }: { show: boolean; placements: PlacementsData | null | undefined }) {
  if (!show || !placements || !placements.checked) return null;
  return (
    <div role="status" data-slot="theme-block-missing" className="flex flex-col gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
      <p className="font-medium">Add the Smart rail block to your theme</p>
      <p>A rail you published is not on a page yet, so shoppers do not see it. Open your theme editor on the page you want, add the Peakhour Smart rail block, and save.</p>
      <ul className="flex flex-wrap gap-3">
        {PAGE_ORDER.map((p) => (
          <li key={p}>
            <a className="underline underline-offset-2" href={placements.editorLinks[p]} target="_blank" rel="noreferrer">{pageWords(p)}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RailsTable({ rails, placements, canDecide, hasSuggestions }: { rails: RailRow[]; placements: PlacementsData | null | undefined; canDecide: boolean; hasSuggestions: boolean }) {
  if (rails.length === 0) return <EmptyState title={NO_RAILS_TITLE} text={noRailsText(canDecide, hasSuggestions)} />;
  return (
    <div className="overflow-x-auto rounded-lg border" data-slot="rails-table">
      <table className="w-full text-sm">
        <caption className="sr-only">Your Smart rails</caption>
        <thead className="bg-muted/40 text-left">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Rail</th>
            <th scope="col" className="px-3 py-2 font-medium">Where</th>
            <th scope="col" className="px-3 py-2 font-medium">How picked</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Clicks</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Orders</th>
            <th scope="col" className="px-3 py-2 font-medium">Status</th>
            <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rails.map((r) => <RailLine key={r.zoneId} rail={r} placements={placements} canDecide={canDecide} />)}
        </tbody>
      </table>
    </div>
  );
}

function RailLine({ rail, placements, canDecide }: { rail: RailRow; placements: PlacementsData | null | undefined; canDecide: boolean }) {
  const publish = usePublishRail();
  const unpublish = useUnpublishRail();
  const [confirming, setConfirming] = useState<"publish" | "off" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = rail.performance;
  const canPublish = !rail.status.published || rail.status.kind === "paused";
  const pending = publish.isPending || unpublish.isPending;

  const run = (what: "publish" | "unpublish") => {
    setError(null);
    const m = what === "publish" ? publish : unpublish;
    m.mutate({ zoneId: rail.zoneId }, {
      onSuccess: () => toast.success(what === "publish" ? "Published. It shows once its block is on a page." : "Switched off. Shoppers no longer see it."),
      onError: (e) => setError(railFailure(e, what)),
    });
  };

  return (
    <tr className="border-t align-top">
      <td className="px-3 py-2">
        <div className="font-medium">{rail.title ?? "Untitled rail"}</div>
        {rail.status.kind === "sync_failed" && rail.mirror.reason && <div className="text-micro text-muted-foreground">{rail.mirror.reason}</div>}
        {rail.servingCount !== null && <div className="text-micro text-muted-foreground">Showing {rail.servingCount} of {rail.productCount} products</div>}
        {error && <div role="alert" className="mt-1 text-micro text-destructive">{error}</div>}
      </td>
      <td className="px-3 py-2">{whereWords(rail, placements)}</td>
      <td className="px-3 py-2">{howPicked(rail)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{p ? p.clicks.toLocaleString() : "—"}{p && p.ctr !== null && <div className="text-micro text-muted-foreground">{percent(p.ctr)} of views</div>}</td>
      <td className="px-3 py-2 text-right tabular-nums">{p ? p.orders.toLocaleString() : "—"}</td>
      <td className="px-3 py-2"><StatusPill tone={TONE[rail.status.tone]}>{rail.status.label}</StatusPill></td>
      <td className="px-3 py-2 text-right">
        {canDecide && (rail.status.published && rail.status.kind !== "paused" ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => setConfirming("off")}>Switch off</Button>
        ) : canPublish ? (
          <Button size="sm" disabled={pending} onClick={() => setConfirming("publish")}>Publish</Button>
        ) : null)}
        <ConfirmAction
          open={confirming === "publish"}
          onOpenChange={(o) => !o && setConfirming(null)}
          title={`Publish "${rail.title ?? "this rail"}"?`}
          what="Switches this rail on for shoppers and sends it to your Shopify store."
          where="On the pages where its block is in your theme"
          stops="Until you switch it off"
          confirmLabel="Publish"
          onConfirm={() => run("publish")}
          pending={pending}
        />
        <ConfirmAction
          open={confirming === "off"}
          onOpenChange={(o) => !o && setConfirming(null)}
          title={`Switch off "${rail.title ?? "this rail"}"?`}
          what="Shoppers stop seeing this rail. Its settings and numbers are kept, so you can publish it again."
          stops="Until you publish it again"
          confirmLabel="Switch off"
          destructive
          onConfirm={() => run("unpublish")}
          pending={pending}
        />
      </td>
    </tr>
  );
}

const verdictTone = (v: RailTest["result"]["verdict"]): StatusTone => (v === "b_ahead" ? "ok" : "info");

/** The test running on a rail: two shelves, each shown to part of your shoppers. Ending it keeps one. */
function TestCard({ rail, canDecide }: { rail: RailRow; canDecide: boolean }) {
  const t = rail.performance!.experiment!;
  const end = useEndRailTest();
  const [winner, setWinner] = useState<"a" | "b" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keep = (w: "a" | "b") => {
    setError(null);
    end.mutate({ zoneId: rail.zoneId, winner: w }, {
      onSuccess: () => toast.success(w === "a" ? "Test ended. The rail stays as it was." : "Test ended. The rail now uses the new shelf."),
      onError: (e) => setError(railFailure(e, "end")),
    });
  };
  const arm = (name: string, a: RailTest["arms"]["a"]) => (
    <div className="rounded-md border p-3">
      <div className="font-medium">{name}</div>
      <div className="text-sm text-muted-foreground">{a.sessions.toLocaleString()} shoppers · {a.clicks.toLocaleString()} clicks · {a.orders.toLocaleString()} orders</div>
    </div>
  );
  return (
    <section aria-label="Running test" data-slot="rails-test" className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Running test: {rail.title ?? "a rail"}</h2>
        <StatusPill tone={verdictTone(t.result.verdict)}>{t.result.label}</StatusPill>
      </div>
      <p className="text-sm text-muted-foreground">Day {t.daysRunning}. {100 - t.splitPct}% of shoppers see the current shelf, {t.splitPct}% see the new one. {t.result.note}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {arm("Current shelf (A)", t.arms.a)}
        {arm("New shelf (B)", t.arms.b)}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {canDecide && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={end.isPending} onClick={() => setWinner("a")}>Keep the current shelf</Button>
          <Button size="sm" disabled={end.isPending} onClick={() => setWinner("b")}>Keep the new shelf</Button>
        </div>
      )}
      <ConfirmAction
        open={winner !== null}
        onOpenChange={(o) => !o && setWinner(null)}
        title="End this test?"
        what={winner === "b" ? "Ends the test and makes the new shelf this rail's own." : "Ends the test and keeps the rail as it is."}
        where="On this rail in your store"
        confirmLabel="End test"
        onConfirm={() => winner && keep(winner)}
        pending={end.isPending}
      />
    </section>
  );
}

function Suggestions({ query, canDecide }: { query: ReturnType<typeof useRailSuggestions>; canDecide: boolean }) {
  const add = useAddRailFromSuggestion();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const shown = query.data?.suggestions ?? [];
  if (query.isPending) return <LoadingState shape="list" label="Loading suggestions" />;
  if (query.isError) return <ErrorState what="rail suggestions" reason="This is a problem reading them, not an empty list." onRetry={() => void query.refetch()} />;
  if (shown.length === 0) {
    return <EmptyState title="No suggestions yet" text="Peakhour suggests rails once your store has the orders and views to base them on." />;
  }
  const run = (railType: string) => {
    setError(null);
    setBusy(railType);
    add.mutate({ railType }, {
      onSuccess: (res) => toast.success(res?.reused ? (res.active ? "This rail is already on your store." : "This rail is already in your list.") : "Added as a draft. Publish it when you are ready."),
      onError: (e) => setError(railFailure(e, "add")),
      onSettled: () => setBusy(null),
    });
  };
  return (
    <section aria-label="Suggested rails" className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Suggestions</h2>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ul className="flex flex-col gap-3">
        {shown.map((s) => (
          <li key={s.railType} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-4">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{s.title}</div>
              <p className="text-sm">{s.why}</p>
              <p className="text-micro text-muted-foreground">{s.evidenceLine}</p>
            </div>
            {s.rail ? (
              <StatusPill tone={TONE[s.rail.status.tone]}>{s.rail.status.label}</StatusPill>
            ) : canDecide ? (
              <Button size="sm" disabled={busy !== null} onClick={() => run(s.railType)}>{busy === s.railType ? "Adding…" : "Add as draft"}</Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
