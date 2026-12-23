"use client";

import Link from "next/link";
import { toast } from "sonner";
import { ErrorState } from "@/components/console/page-states";
import { Switch } from "@/components/ui/switch";
import { AiPauseControl } from "@/components/inbox/ai-pause";
import { WhatsappRepliesControl } from "@/components/inbox/whatsapp-replies";
import { useAssistantWhere, useSetStoreChat } from "@/hooks/use-commerce-console";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import {
  addBlockedWhy,
  canChangeWhere,
  pressError,
  storeChatBadge,
  storeChatLine,
  whatsappBadge,
  whatsappNumberLine,
  type AssistantWhere,
  type Badge,
} from "@/lib/assistant-where";

import { formatInBusinessZone } from "@/lib/zoned-format";
const TONE: Record<Badge["tone"], string> = {
  success: "bg-success/15 text-success-on-tint",
  warning: "bg-warning/15 text-warning-on-tint",
  neutral: "bg-muted text-muted-foreground",
};

const dayText = (iso: string | null): string => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? formatInBusinessZone(d, "en-GB", { day: "numeric", month: "short" }) : "";
};

function BadgePill({ badge }: { badge: Badge }) {
  return <span className={`rounded-full px-2 py-0.5 text-micro font-medium ${TONE[badge.tone]}`}>{badge.text}</span>;
}

/**
 * "Where it's on" (Commerce › Shopper assistant): the store chat (is it in the theme, is it on the online store), WhatsApp, and the one pause that covers both.
 * Pure given its data so each state can be asserted; `AssistantWhereCard` wires the reads and the switches.
 */
export function AssistantWhereView({
  where,
  canToggle,
  busy,
  onSetStoreChat,
  children,
}: {
  where: AssistantWhere;
  canToggle: boolean;
  busy: boolean;
  onSetStoreChat: (patch: { live?: boolean; membersOnly?: boolean }) => void;
  /** The pause and WhatsApp's "Order messages only", which are the inbox desk's own controls. */
  children?: React.ReactNode;
}) {
  const s = where.assistantStatus;
  const store = storeChatBadge(s);
  const wa = whatsappBadge(s);
  const why = addBlockedWhy(s);
  const live = s?.live === true;
  // the switch is drawn only from a value the api sent: an unread one is "Not checked", never "off"
  const membersKnown = s !== null && typeof where.assistantMembersOnly === "boolean";
  const editor = where.themeEditorAddBlockUrl ?? where.themeEditorUrl ?? null;
  const activate = where.assistantActivateUrl ?? null;
  const numberLine = whatsappNumberLine(where.whatsappNumber);
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" data-testid="assistant-where">
      <h2 className="font-display text-[0.9375rem] font-semibold">Where it&apos;s on</h2>

      {where.storeChat ? (
        <div className="flex flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0" data-testid="where-store-chat">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-sm font-semibold">Chat on your online store</b>
            <BadgePill badge={store} />
          </div>
          <p className="text-xs text-muted-foreground">{storeChatLine(s, dayText)}</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            <li className="flex items-center justify-between gap-3">
              <span>Switched on in your theme</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {s?.embed === "on" ? "Yes" : s?.embed === "off" ? "No" : "Not checked"}
                {s?.embed !== "on" && (activate ?? editor) ? (
                  <a href={(activate ?? editor)!} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">
                    Open the theme editor
                  </a>
                ) : null}
              </span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="flex flex-col">
                <span>Added to your online store</span>
                {why && !live ? <span className="text-xs text-muted-foreground">{why}</span> : null}
              </span>
              <Switch
                checked={live}
                disabled={!canToggle || busy || s === null || (!live && why !== null)}
                aria-label="Added to your online store"
                onCheckedChange={(next) => onSetStoreChat({ live: next })}
              />
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="flex flex-col">
                <span>Only signed-in customers</span>
                {membersKnown ? null : <span className="text-xs text-muted-foreground">Not checked</span>}
              </span>
              <Switch
                checked={where.assistantMembersOnly === true}
                disabled={!canToggle || busy || !membersKnown}
                aria-label="Only signed-in customers"
                onCheckedChange={(next) => onSetStoreChat({ membersOnly: next })}
              />
            </li>
          </ul>
          {!canToggle ? <p className="text-xs text-muted-foreground">Only an owner or admin changes these.</p> : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1 border-t pt-3" data-testid="where-whatsapp">
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-sm font-semibold">WhatsApp</b>
          <BadgePill badge={wa} />
          {s && s.whatsappConnected === false ? (
            <Link href="/dashboard/settings/whatsapp" className="ml-auto text-sm underline-offset-2 hover:underline">
              Connect WhatsApp
            </Link>
          ) : (
            <Link href="/dashboard/inbox" className="ml-auto text-sm underline-offset-2 hover:underline">
              Open conversations
            </Link>
          )}
        </div>
        {numberLine ? <p className="text-xs text-muted-foreground" data-testid="where-whatsapp-number">{numberLine}</p> : null}
      </div>
      {children}
      {/* drawn only when an Instagram account is connected: an unread or absent connection draws no row (never "not connected") */}
      {where.instagramConnected === true ? (
        <div className="flex flex-col gap-1 border-t pt-3" data-testid="where-instagram">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-sm font-semibold">Instagram messages</b>
            <BadgePill badge={{ text: "Your team answers these", tone: "neutral" }} />
            <Link href="/dashboard/inbox" className="ml-auto text-sm underline-offset-2 hover:underline">
              Open conversations
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">Your team answers these today. The assistant does not reply on Instagram or Facebook yet.</p>
        </div>
      ) : null}
    </section>
  );
}

export function AssistantWhereCard() {
  const q = useAssistantWhere();
  const set = useSetStoreChat();
  const role = useOrgRole();
  if (q.isPending) return <p className="rounded-lg border bg-card px-4 py-3.5 text-sm text-muted-foreground">Checking where it&apos;s on</p>;
  if (q.isError || !q.data) {
    return (
      <section className="rounded-lg border bg-card px-4 py-3.5">
        <ErrorState what="where the assistant is on" onRetry={() => void q.refetch()} />
      </section>
    );
  }
  return (
    <AssistantWhereView
      where={q.data}
      canToggle={canChangeWhere(role)}
      busy={set.isPending}
      onSetStoreChat={(patch) =>
        set.mutate(patch, {
          onError: (e) => toast.error(pressError(e)),
          onSuccess: () => toast.success(patch.live === true ? "Added to your online store" : patch.live === false ? "Taken off your online store" : "Saved"),
        })
      }
    >
      <AiPauseControl role={role} variant="card" />
      <WhatsappRepliesControl role={role} />
    </AssistantWhereView>
  );
}
