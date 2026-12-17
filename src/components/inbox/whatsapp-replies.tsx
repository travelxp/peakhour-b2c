"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useDeskSettings, useSetWhatsappOrderOnly } from "@/hooks/use-inbox-desk";
import { actionError } from "@/lib/inbox-customer";
import { canPauseAssistant, createFlightGuard, type WhatsappOrderOnly, type WhatsappOrderOnlyCopy } from "@/lib/inbox-desk";

/**
 * "WhatsApp replies" beside the assistant's pause in Autopilot: "Order messages only", and, while that is on, keeping other chats out.
 *
 * ★THE WORDS ARE THE API'S (`whatsappOrderOnlyCopy` from `GET /v1/inbox-desk/settings`), shown as sent, so this and the Shopify app
 * cannot say different things. Only an owner or admin has the switches, as with the pause. Everyone else reads the state.
 * Each switch saves on its own and shows the saved value only.
 */
/** OR: beside "Order messages only"; drawn only when the api sends the field. */
export const AUTO_ADDRESS_TITLE = "Change addresses without asking me";
/** Cancels and refunds cannot be undone, so they are never automatic. */
export const AUTO_ALWAYS_ASKS = "Cancels and refunds always ask you. They can never be made automatic.";
export const AUTO_ADDRESS_HELP = "Only for orders that have not shipped. The customer is told once Shopify has the new address. A request from the chat on your website always waits for you.";

export function WhatsappRepliesView({
  copy,
  value,
  canToggle,
  busy,
  onToggle,
}: {
  copy: WhatsappOrderOnlyCopy;
  value: WhatsappOrderOnly;
  canToggle: boolean;
  busy: Record<keyof WhatsappOrderOnly, boolean>;
  onToggle: (key: keyof WhatsappOrderOnly, next: boolean) => void;
}) {
  const row = (key: keyof WhatsappOrderOnly, title: string, line: string) => (
    <div className="mt-2 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{line}</p>
      </div>
      {canToggle ? (
        <Switch checked={value[key] === true} disabled={busy[key]} aria-label={title} onCheckedChange={(next) => onToggle(key, next)} />
      ) : (
        // the second switch has one sentence for both states, so a reader is told which it is
        key !== "on" && <span className="shrink-0 text-xs text-muted-foreground">{value[key] === true ? "On" : "Off"}</span>
      )}
    </div>
  );
  return (
    <div role="group" aria-label="WhatsApp replies" data-testid="whatsapp-replies" className="mt-3 rounded-lg border bg-muted/30 p-3 text-sm">
      <p className="text-xs font-medium text-muted-foreground">WhatsApp replies</p>
      {row("on", copy.title, value.on ? copy.on : copy.off)}
      {value.on && row("keepOtherChatsOut", copy.keepOutTitle, copy.keepOut)}
      <p className="mt-2 text-xs text-muted-foreground">{copy.note}</p>
      {/* the Inbox's offer after an Allow turns this on; this is where it is changed (Settings › Autonomy › Order requests) */}
      {typeof value.autoAddressChanges === "boolean" && (
        <div role="group" aria-label="Order requests" data-testid="order-requests-settings" className="mt-3 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">Order requests</p>
          {row("autoAddressChanges", AUTO_ADDRESS_TITLE, AUTO_ADDRESS_HELP)}
          <p className="mt-2 text-xs text-muted-foreground">{AUTO_ALWAYS_ASKS}</p>
        </div>
      )}
    </div>
  );
}

function useSwitchSave() {
  const save = useSetWhatsappOrderOnly();
  const guard = useState(createFlightGuard)[0];
  return {
    busy: save.isPending,
    run: (patch: Partial<WhatsappOrderOnly>) =>
      void guard.run(async () => {
        try {
          await save.mutateAsync(patch);
          toast.success("WhatsApp replies setting saved.");
        } catch (e) {
          toast.error(actionError(e, "Saving the WhatsApp replies setting"));
        }
      }),
  };
}

export function WhatsappRepliesControl({ role }: { role: string | null }) {
  const { data } = useDeskSettings();
  const onSave = useSwitchSave();
  const keepSave = useSwitchSave();
  const addressSave = useSwitchSave();
  // nothing before the server has answered, and nothing from an older api without the fields
  if (!data?.whatsappOrderOnly || !data.whatsappOrderOnlyCopy) return null;
  return (
    <WhatsappRepliesView
      copy={data.whatsappOrderOnlyCopy}
      value={data.whatsappOrderOnly}
      canToggle={canPauseAssistant(role)}
      busy={{ on: onSave.busy, keepOtherChatsOut: keepSave.busy, autoAddressChanges: addressSave.busy }}
      onToggle={(key, next) => (key === "on" ? onSave : key === "keepOtherChatsOut" ? keepSave : addressSave).run({ [key]: next })}
    />
  );
}
