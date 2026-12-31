"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { NeedsYouList } from "@/components/console/needs-you-list";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { Button } from "@/components/ui/button";
import { RoleFence } from "@/components/role-fence";
import { WhatsappRepliesControl } from "@/components/inbox/whatsapp-replies";
import { WhatsAppEmbeddedSignup } from "@/components/integrations/whatsapp-embedded-signup";
import { movedFromNotice, type MovedFields } from "@/components/integrations/whatsapp-connect-outcome";
import { WhatsAppTabs } from "@/components/whatsapp/whatsapp-tabs";
import { WA_KEY } from "@/lib/wa-marketing-key";
import { useDeskSettings } from "@/hooks/use-inbox-desk";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import { useMessageList, useNumberHealth, useWaConnection, useWaResults } from "@/hooks/use-wa-channel";
import { useCommerceStores } from "@/hooks/use-commerce-stores";
import { useAuth } from "@/providers/auth-provider";
import { CONTENT_HOME } from "@/lib/content-nav";
import { WA_NEW_MESSAGE, WA_TEMPLATES, countText, feeText, healthText, storeRows, needsHeadline, needsRows, nothingBlockedText, windowText, STATE_WORD, type MessageList, type MessageRow, type WaResults } from "@/lib/wa-channel";

type Source = "peakhour" | "shopify" | "wordpress";

/**
 * Content > WhatsApp. Answers "is WhatsApp working, and what is stopping it?": what is blocked comes first, each message says what depends on it.
 * Connect, reconnect, switch business and disconnect are the existing signup card, behind "Connection settings" once there is a number.
 * Not connected, the whole page is that one choice and nothing else shows.
 */
export function WhatsAppOverview({ shop, source }: { shop?: string; source: Source }) {
  const conn = useWaConnection();
  const qc = useQueryClient();
  // ★ connecting or disconnecting WhatsApp decides the cart status' whatsappReady: it refetches too (review round 3, 2026-12-24)
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["wa-channel"] });
    void qc.invalidateQueries({ queryKey: [WA_KEY] });
  };
  // with ?shop= the page is for that store's business, which may not be the signed-in one: only its own signup card is shown, never this session's Connected view
  const connected = !shop && conn.data?.connected === true;
  // what the connect said (a number still to register, a number moved here) is kept past the card, which gives way to the Connected view
  const [note, setNote] = useState<{ registration: string | null; moved: string | null } | null>(null);
  const onConnected = (r: MovedFields & { registrationMessage?: string }) => {
    setNote({ registration: r.registrationMessage ?? null, moved: movedFromNotice(r) });
    refresh();
  };

  return (
    <PageShell width="wide">
      <Link href={CONTENT_HOME} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Content
      </Link>
      <PageHeader
        title="WhatsApp"
        description="The number your customers message, and the messages you may start with them."
        icon={<ChannelLogo channel="whatsapp" size={28} />}
        actions={
          connected ? (
            <>
              <StatusPill tone="ok">Connected</StatusPill>
              {conn.data?.phoneNumber ? <span className="text-sm text-muted-foreground">{conn.data.name ? `${conn.data.name} · ` : ""}{conn.data.phoneNumber}</span> : null}
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link href="/dashboard/inbox"><MessageCircle className="size-3.5" aria-hidden /> Open chats</Link>
              </Button>
            </>
          ) : null
        }
      />
      {shop ? (
        <RoleFence needs="manage" what="connect WhatsApp">
          <WhatsAppEmbeddedSignup shop={shop} source={source} onConnected={onConnected} onDisconnected={refresh} />
        </RoleFence>
      ) : conn.isPending ? (
        <LoadingState shape="tiles" label="Checking your WhatsApp number…" />
      ) : conn.isError ? (
        <ErrorState what="your WhatsApp number" reason="Peakhour could not check it just now. Nothing has changed." onRetry={() => void conn.refetch()} />
      ) : !connected ? (
        <RoleFence needs="manage" what="connect WhatsApp">
          <WhatsAppEmbeddedSignup source={source} onConnected={onConnected} onDisconnected={refresh} />
        </RoleFence>
      ) : (
        <Connected shop={shop} source={source} onChanged={refresh} note={note} onDismissNote={() => setNote(null)} />
      )}
    </PageShell>
  );
}

function Connected({ shop, source, onChanged, note, onDismissNote }: { shop?: string; source: Source; onChanged: () => void; note: { registration: string | null; moved: string | null } | null; onDismissNote: () => void }) {
  const conn = useWaConnection();
  const list = useMessageList();
  const results = useWaResults(28);
  return (
    <>
      <WhatsAppTabs count={list.data?.total} />
      {conn.data?.needsReauth ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">Waiting for Meta.</strong> Peakhour has lost access to your WhatsApp account, so it can&apos;t see Meta&apos;s answers or send. Reconnect it under Connection settings below.
          </span>
        </div>
      ) : null}
      {note && (note.registration || note.moved) ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">WhatsApp is connected.</strong>{" "}
            {[note.registration, note.moved].filter(Boolean).join(" ")}
          </span>
          <Button size="sm" variant="outline" onClick={onDismissNote}>Got it</Button>
        </div>
      ) : null}
      {conn.data?.notice ? <p role="status" className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">{conn.data.notice}</p> : null}
      <NeedsBlock list={list} />
      <Figures results={results} />
      <ReadyBlock list={list.data} loading={list.isPending} error={list.isError} onRetry={() => void list.refetch()} />
      <WhereItWorks />
      <OrderRequests />
      <ConnectionSettings shop={shop} source={source} onChanged={onChanged} open={conn.data?.needsReauth === true} />
    </>
  );
}

function NeedsBlock({ list }: { list: ReturnType<typeof useMessageList> }) {
  const rows = list.data ? needsRows(list.data.rows) : [];
  return (
    <NeedsYouList
      items={rows}
      status={list.isError ? "error" : list.isPending ? "loading" : "ok"}
      onRetry={() => void list.refetch()}
      summary={rows.length ? needsHeadline(list.data!.rows) : undefined}
      emptyText={list.data ? nothingBlockedText(list.data) : "Nothing is waiting on you."}
    />
  );
}

function Figures({ results }: { results: ReturnType<typeof useWaResults> }) {
  if (results.isPending) return <LoadingState shape="tiles" label="Loading your WhatsApp figures" />;
  if (results.isError) return <ErrorState what="your WhatsApp figures" reason="This is a problem reading them, not zero." onRetry={() => void results.refetch()} />;
  const r: WaResults = results.data;
  const when = windowText(r.window);
  return (
    <TileGrid>
      <Tile label="Cart reminders sent" value={countText(r.carts.sent)} source={`${countText(r.carts.cameBack)} carts came back · Abandoned carts · ${when}`} href="/dashboard/commerce/carts" />
      <Tile label="Promo messages sent" value={countText(r.promos.sent)} source={`${countText(r.promos.orders)} orders within 7 days · ${r.promos.count} ${r.promos.count === 1 ? "promo" : "promos"} · ${when}`} href="/dashboard/commerce/broadcasts" />
      {r.fee.state === "ok" || r.fee.state === "partial" ? (
        <Tile label="Meta's fee for promos" value={feeText(r.fee.minor, r.fee.currency)} source={`${r.fee.state === "partial" ? `Not counting ${r.fee.unpriced} ${r.fee.unpriced === 1 ? "promo" : "promos"} with no quoted rate. ` : ""}${r.fee.perMessageMinor !== null ? `${feeText(r.fee.perMessageMinor, r.fee.currency)} a message, ` : ""}billed by Meta for each message delivered, not by Peakhour`} />
      ) : (
        <Tile label="Meta's fee for promos" na={r.fee.state === "mixed_currency" ? "Promos went out in more than one currency, so there is no single total." : "No promo messages sent in this period."} />
      )}
      <HealthTile />
    </TileGrid>
  );
}

/** Meta's quality rating and daily limit for this number. Loading, "could not ask" and "lost access" are each their own state, never an empty tile. */
function HealthTile() {
  const health = useNumberHealth();
  const label = "Health of your number";
  if (health.isPending) return <Tile label={label} value="…" source="Checking your number with Meta…" />;
  if (health.isError) {
    const lost = (health.error as { status?: number } | null)?.status === 409;
    return lost ? (
      <Tile label={label} na="Waiting for Meta. Reconnect WhatsApp under Connection settings to see it." />
    ) : (
      <Tile label={label} na="Couldn't ask Meta just now." source={<Button size="sm" variant="outline" onClick={() => void health.refetch()}>Try again</Button>} />
    );
  }
  if (!health.data) return <Tile label={label} na="WhatsApp is not connected." />;
  if (health.data.state === "checking") return <Tile label={label} value="…" source="Checking your number with Meta…" />;
  const t = healthText(health.data);
  return <Tile label={label} value={t.value} source={t.source} />;
}

function ReadyBlock({ list, loading, error, onRetry }: { list: MessageList | undefined; loading: boolean; error: boolean; onRetry: () => void }) {
  const own: MessageRow[] = list?.rows.filter((r) => r.source === "peakhour") ?? [];
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="wa-ready">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id="wa-ready" className="font-display text-[0.9375rem] font-semibold">What Peakhour can send for you</h2>
        {list ? <span className="ml-auto text-sm text-muted-foreground">{list.peakhour.ready} of {list.peakhour.total} ready</span> : null}
      </div>
      {loading ? (
        <LoadingState shape="list" label="Loading your messages" />
      ) : error ? (
        <ErrorState what="your messages" onRetry={onRetry} />
      ) : own.length === 0 ? (
        <p className="text-sm text-muted-foreground">Peakhour is setting up your messages with Meta. They show here as soon as it has sent them.</p>
      ) : (
        <ul className="flex flex-col">
          {own.map((r) => {
            const worst = r.languages.find((l) => l.state !== "approved") ?? r.languages[0];
            const s = worst ? STATE_WORD[worst.state] : STATE_WORD.not_sent;
            return (
              <li key={r.key} className="flex flex-wrap items-center gap-2.5 border-t py-2 first:border-t-0 text-sm">
                <span className="flex min-w-44 flex-1 flex-col gap-px">
                  <span className="font-semibold">{r.title}</span>
                  <span className="text-micro text-muted-foreground">{r.usedIn ? `Needed for ${r.usedIn.toLowerCase()}` : "Sent by Peakhour"}</span>
                </span>
                <StatusPill tone={s.tone}>{worst?.state === "waiting" ? "Waiting for Meta" : s.word}</StatusPill>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-micro text-muted-foreground">Meta reads every message you start before it can be sent. It usually answers within a day.</p>
      <div>
        <Button asChild size="sm" variant="outline"><Link href={WA_TEMPLATES}>See all messages</Link></Button>
        {" "}
        <Button asChild size="sm" variant="ghost"><Link href={WA_NEW_MESSAGE}>New message</Link></Button>
      </div>
    </section>
  );
}

const WHERE: ReadonlyArray<{ title: string; text: string; href: string }> = [
  { title: "Customer chats", text: "Reply in your own words for 24 hours after a customer writes", href: "/dashboard/inbox" },
  { title: "Support results", text: "Chats answered and orders helped", href: "/dashboard/inbox/results" },
  { title: "Shopping assistant", text: "What it may answer on this number", href: "/dashboard/commerce/assistant" },
];

function WhereItWorks() {
  return (
    <section className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="wa-where">
      <h2 id="wa-where" className="font-display text-[0.9375rem] font-semibold">Where WhatsApp works</h2>
      <ul className="flex flex-col">
        {WHERE.map((w) => (
          <li key={w.title} className="flex flex-wrap items-center gap-2.5 border-t py-2 first:border-t-0 text-sm">
            <span className="flex min-w-44 flex-1 flex-col gap-px">
              <span className="font-semibold">{w.title}</span>
              <span className="text-micro text-muted-foreground">{w.text}</span>
            </span>
            <Button asChild size="sm" variant="outline"><Link href={w.href}>Open</Link></Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OrderRequests() {
  const role = useOrgRole();
  const desk = useDeskSettings();
  return (
    <section className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="wa-orders">
      <h2 id="wa-orders" className="font-display text-[0.9375rem] font-semibold">Order requests</h2>
      <p className="text-sm text-muted-foreground">
        Shoppers who write about a recent order can ask for a new delivery address, a cancel, a refund, or where it is. Your team approves each request.
        Chats that are not about a recent order are not saved while Order messages only is on.
      </p>
      {desk.isError ? <ErrorState what="the order request settings" onRetry={() => void desk.refetch()} /> : desk.isPending ? <LoadingState shape="form" label="Loading the order request settings" /> : <WhatsappRepliesControl role={role} />}
    </section>
  );
}

/** The store(s) linked to this business, with the way to their settings. Loading, error and none are different things. */
function StoreRow() {
  const stores = useCommerceStores();
  if (stores.isPending) return <p className="text-sm text-muted-foreground">Checking your store…</p>;
  if (stores.isError) {
    return (
      <p className="text-sm">
        Couldn&apos;t load your store. <Button size="sm" variant="outline" onClick={() => void stores.refetch()}>Try again</Button>
      </p>
    );
  }
  const rows = storeRows(stores.data ?? []);
  if (rows.length === 0) {
    return (
      <p className="text-sm">
        Store: <span className="text-muted-foreground">none linked to this business.</span> <Link href="/dashboard/integrations" className="underline underline-offset-2">Connect a store</Link>
      </p>
    );
  }
  return (
    <>
      {rows.map((r) => (
        <p key={r.id} className="text-sm">
          Store: <strong className="font-semibold">{r.domain}</strong>, on {r.platformName}. <span className="text-muted-foreground">Belongs to this business.</span>{" "}
          <Link href="/dashboard/integrations" className="underline underline-offset-2">Store settings</Link>
        </p>
      ))}
    </>
  );
}

/** `open`: access is lost, so the reconnect card is not folded away (the cart button's "Reconnect WhatsApp" lands here). */
function ConnectionSettings({ shop, source, onChanged, open }: { shop?: string; source: Source; onChanged: () => void; open?: boolean }) {
  const { business } = useAuth();
  return (
    <details open={open} className="group rounded-lg border bg-card px-4 py-3.5">
      <summary className="cursor-pointer font-display text-[0.9375rem] font-semibold">Connection settings</summary>
      <div className="mt-3 flex flex-col gap-3">
        {business?.name ? <p className="text-sm">Business: <strong className="font-semibold">{business.name}</strong></p> : null}
        <StoreRow />
        <RoleFence needs="manage" what="reconnect or disconnect WhatsApp">
          <WhatsAppEmbeddedSignup shop={shop} source={source} onConnected={onChanged} onDisconnected={onChanged} />
        </RoleFence>
        <p className="text-sm text-muted-foreground">
          Your own chat with Peakhour is separate: <Link href="/dashboard/settings/whatsapp" className="underline underline-offset-2">Peakhour on WhatsApp</Link>.
        </p>
      </div>
    </details>
  );
}
