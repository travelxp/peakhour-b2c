"use client";

import { useState } from "react";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSaveAutoWrite } from "@/hooks/use-autonomy-page";
import { CHANNEL_COPY, CHANNEL_MODE_OPTIONS, autoWriteErrorMessage, channelMeaning, selfConfirmText, type AutoWriteChannelRow, type AutoWriteStatus, type ChannelMode } from "@/lib/auto-write";

interface ViewProps {
  channels: AutoWriteChannelRow[];
  allChannelsOff: boolean;
  busy: boolean;
  error: string | null;
  /** The channel whose Post by itself confirm is showing. */
  confirming: string | null;
  onChoose: (row: AutoWriteChannelRow, mode: ChannelMode) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** The per-channel control as a pure view: one row per channel, Off / Ask me first / Post by itself, with the meaning of the chosen one beneath. */
export function ChannelModesView(p: ViewProps) {
  const asking = p.channels.find((c) => c.channel === p.confirming);
  return (
    <section className="grid gap-2" aria-label={CHANNEL_COPY.heading} data-testid="channel-modes">
      <h3 className="text-sm font-medium">{CHANNEL_COPY.heading}</h3>
      {p.allChannelsOff ? (
        <p role="status" className="text-micro text-muted-foreground" data-testid="channel-modes-all-off">
          {CHANNEL_COPY.allOff}
        </p>
      ) : null}
      <ul className="divide-y rounded-lg border">
        {p.channels.map((c) => (
          <li key={c.channel} className="grid gap-1.5 p-3" data-testid={`channel-mode-${c.channel}`}>
            <ChannelLogo channel={c.channel} showName />
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={c.mode}
              disabled={p.busy}
              aria-label={`Automatic writing for ${c.name}`}
              className="flex-wrap justify-start"
              onValueChange={(v) => {
                if (v && v !== c.mode) p.onChoose(c, v as ChannelMode);
              }}
            >
              {CHANNEL_MODE_OPTIONS.map((o) => (
                <ToggleGroupItem key={o.key} value={o.key} className="px-3" aria-label={`${o.label} for ${c.name}`} disabled={o.key === "self" && !c.canSelf && c.mode !== "self"}>
                  {o.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-micro text-muted-foreground">{channelMeaning(c.mode)}</p>
            {!c.canSelf ? <p className="text-micro text-muted-foreground">{CHANNEL_COPY.ownersOnly}</p> : null}
            {!c.connected ? <p className="text-micro text-muted-foreground">{CHANNEL_COPY.notConnected}</p> : null}
          </li>
        ))}
      </ul>
      {p.error ? (
        <p role="alert" className="text-sm text-destructive-on-tint" data-testid="channel-modes-error">
          {p.error}
        </p>
      ) : null}
      <ConfirmAction
        open={asking !== undefined}
        onOpenChange={(o) => {
          if (!o) p.onCancel();
        }}
        title={CHANNEL_COPY.confirmTitle}
        what={asking ? selfConfirmText(asking.name) : ""}
        where={asking?.name}
        stops="You can change this back here at any time."
        confirmLabel={CHANNEL_COPY.confirmYes}
        cancelLabel={CHANNEL_COPY.confirmKeep}
        pending={p.busy}
        onConfirm={p.onConfirm}
      />
    </section>
  );
}

/** The container: Off and Ask me first save at once; Post by itself asks first. Saves go through the same hook as the rest of the card, so a refusal is said in the api's words. */
export function ChannelModes({ status }: { status: AutoWriteStatus }) {
  const save = useSaveAutoWrite();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const channels = status.channels ?? [];
  if (channels.length === 0) return null;

  function put(channel: string, mode: ChannelMode) {
    setError(null);
    save.mutate({ channels: { [channel]: mode } }, { onError: (err) => setError(autoWriteErrorMessage(err)) });
  }

  return (
    <ChannelModesView
      channels={channels}
      allChannelsOff={status.allChannelsOff === true}
      busy={save.isPending}
      error={error}
      confirming={confirming}
      onChoose={(row, mode) => (mode === "self" ? setConfirming(row.channel) : put(row.channel, mode))}
      onConfirm={() => {
        const c = confirming;
        setConfirming(null);
        if (c) put(c, "self");
      }}
      onCancel={() => setConfirming(null)}
    />
  );
}
