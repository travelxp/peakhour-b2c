"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useSaveWaSettings } from "@/hooks/use-wa-marketing";
import { useSetAiPause, useSetWhatsappOrderOnly } from "@/hooks/use-inbox-desk";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { useWaConnection } from "@/hooks/use-wa-channel";
import { useActiveStore } from "@/providers/active-store-provider";
import { api, ApiError } from "@/lib/api";
import { openFeedback } from "@/lib/dashboard-events";
import { cartButtonBlock, cartThemeStep, QUIET_NUMBER_LINE, ASSISTANT_PAUSED_LINE, type CartButtonStatus } from "@/lib/carts-ac";
import type { WaOverview } from "@/lib/wa-marketing";

/**
 * The cart button card when the button cannot work (owner 2026-12-28: "easy to understand and let user do the next action with a single click"):
 * one plain sentence and ONE enabled button that fixes it, where the switch would be. The words are the Shopify app's too.
 * ★ Always mounted: what a press did is said after the blocked state has gone.
 */
export const WHATSAPP_PAGE = "/dashboard/content/whatsapp";
export const ALSO_REPLIES_LINE = "The assistant will then also reply to other WhatsApp messages on your number.";
export const ON_STORE_LINE = "It's on your store. To see it, add a product and open your cart.";
export const THEME_STEP_LINE = "The button is turned on. One more step: add it to your theme and press Save.";
export const THEME_SAVE_STEP_LINE = "The button is turned on. One more step: open your theme and press Save. The button is already switched on there.";
export const UNCONFIRMED_LINE = "We couldn't confirm that change. Check this card before you try again.";

const FIX = {
  quiet_number: { sentence: QUIET_NUMBER_LINE, add: "Turn on replies and add to my store", only: "Turn on WhatsApp replies", done: "WhatsApp replies are on.", what: "turn on WhatsApp replies" },
  assistant_paused: { sentence: ASSISTANT_PAUSED_LINE, add: "Resume assistant and add to my store", only: "Resume assistant", done: "Your assistant is resumed.", what: "resume your assistant" },
} as const;

type Note = { text: string; error?: boolean; theme?: boolean };

/** A clear refusal (4xx) changed nothing. A 5xx or a lost answer may have landed, so it is never said to have changed nothing. */
function refusal(e: unknown): string {
  if (!(e instanceof ApiError) || e.status >= 500) return UNCONFIRMED_LINE;
  return /nothing was changed/i.test(e.message) ? e.message : `${e.message.replace(/[.\s]+$/, "")}. Nothing was changed.`;
}

export function CartButtonBlocked({ button, theme, onRefresh }: { button: CartButtonStatus; theme: { url: string; switchedOn: boolean } | null; onRefresh: () => void }) {
  const block = cartButtonBlock(button);
  const { path } = useActiveStore();
  const save = useSaveWaSettings();
  const orderOnly = useSetWhatsappOrderOnly();
  const pause = useSetAiPause();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const read = async (): Promise<CartButtonStatus | null> => {
    try {
      return (await api.get<WaOverview>(path("/v1/commerce/wa-marketing/overview"))).recovery.cartButton ?? null;
    } catch {
      return null;
    }
  };

  /** ★ One press: the fix, then (only where the button was not added, and only after a FRESH read shows the fix took) the add. */
  async function press(kind: "quiet_number" | "assistant_paused") {
    if (busy) return;
    const add = button.enabled === false;
    setBusy(true);
    setNote(null);
    const say = (n: Note) => {
      if (alive.current) setNote(n);
    };
    try {
      try {
        if (kind === "quiet_number") await orderOnly.mutateAsync({ on: false });
        else await pause.mutateAsync(false);
      } catch (e) {
        return say({ text: refusal(e), error: true });
      }
      const fresh = await read();
      // ★ a read that failed, still names this reason, or could not check WhatsApp confirms nothing: nothing else is changed
      if (!fresh || fresh.whatsappReady === null || fresh.hiddenReason === kind) return say({ text: UNCONFIRMED_LINE, error: true });
      // ★ left the page (another store or business): the second write is not made for a screen nobody is on
      if (!alive.current) return;
      // another reason now blocks it: the card shows that one with its own button
      if (!add || fresh.enabled !== false || cartButtonBlock(fresh)) return say({ text: FIX[kind].done });
      let published = false;
      try {
        const r = (await save.mutateAsync({ cartButton: { enabled: true } })) as { cartButtonPublished?: boolean };
        published = r?.cartButtonPublished === true;
      } catch (e) {
        const after = await read();
        if (after?.enabled !== true) return say({ text: `${FIX[kind].done} We couldn't add the button. ${refusal(e)}`, error: true });
      }
      // ★ "on your store" only where the theme is known to carry it; otherwise the theme step is what is left
      say(fresh.embedSeen === true || (published && fresh.viaAssistant === true) ? { text: ON_STORE_LINE } : { text: THEME_STEP_LINE, theme: true });
    } finally {
      // the screen shows what the server holds, whatever happened
      onRefresh();
      if (alive.current) setBusy(false);
    }
  }

  return (
    <>
      {block && (
        <div className="flex flex-col items-start gap-2" data-button-blocked={block.kind}>
          {block.kind === "quiet_number" || block.kind === "assistant_paused" ? (
            <FixAction kind={block.kind} add={button.enabled === false} busy={busy} onPress={press} />
          ) : block.kind === "shared" ? (
            <>
              <p className="text-sm">{block.sentence}</p>
              <Button size="sm" onClick={() => openFeedback({ kind: "question" })}>Raise a ticket</Button>
            </>
          ) : (
            <NotConnected />
          )}
        </div>
      )}
      {/* ★ a later read that can no longer confirm the store has it speaks in the theme row; "It's on your store" beside it would contradict it */}
      {note && !(note.text === ON_STORE_LINE && cartThemeStep(button) !== "none") && (
        <p role={note.error ? "alert" : "status"} className={note.error ? "text-sm text-destructive" : "text-sm"} data-button-note>
          {note.theme && theme?.switchedOn ? THEME_SAVE_STEP_LINE : note.text}
          {note.theme && theme && <> <a className="underline" href={theme.url} target="_blank" rel="noreferrer">Open theme editor ↗</a></>}
        </p>
      )}
    </>
  );
}

/** ★ Someone who may not change it is told who can, never given a dead button (the api's requireRole("admin")). */
function FixAction({ kind, add, busy, onPress }: { kind: "quiet_number" | "assistant_paused"; add: boolean; busy: boolean; onPress: (k: "quiet_number" | "assistant_paused") => void }) {
  const f = FIX[kind];
  const roleLine = useRoleNote("manage", f.what);
  return (
    <>
      <p className="text-sm">{f.sentence}</p>
      {roleLine ? (
        <p className="text-sm text-muted-foreground">{roleLine}</p>
      ) : (
        <>
          <Button size="sm" disabled={busy} onClick={() => onPress(kind)}>{busy ? "Working…" : add ? f.add : f.only}</Button>
          {kind === "quiet_number" && <p className="text-micro text-muted-foreground">{ALSO_REPLIES_LINE}</p>}
        </>
      )}
    </>
  );
}

/** Connecting is Meta's own sign-in window, so this goes to the page that has it. A lost connection (`needsReauth`) says Reconnect. */
function NotConnected() {
  const conn = useWaConnection();
  const reconnect = conn.data?.needsReauth === true;
  const roleLine = useRoleNote("manage", reconnect ? "reconnect WhatsApp" : "connect WhatsApp");
  if (conn.isPending) return <p className="text-sm text-muted-foreground">Checking WhatsApp…</p>;
  // the connection read failed: we cannot tell which of the two it is, so both are named
  const verb = reconnect ? "Reconnect" : conn.isError ? "Connect or reconnect" : "Connect";
  return (
    <>
      <p className="text-sm">{verb} WhatsApp to use this.</p>
      {roleLine ? (
        <p className="text-sm text-muted-foreground">{roleLine}</p>
      ) : (
        <Button asChild size="sm">
          <Link href={WHATSAPP_PAGE}>{reconnect ? "Reconnect" : "Connect"} WhatsApp</Link>
        </Button>
      )}
    </>
  );
}
