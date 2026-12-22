"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAutoWriteChannels } from "@/hooks/use-needs-ok";
import { CONNECTION_UNKNOWN_WORDS, MODE_WORDS, autoWriteSummary } from "@/lib/content-needs-ok";

const AUTONOMY = "/dashboard/settings/autonomy";

const MEANS: ReadonlyArray<{ mode: keyof typeof MODE_WORDS; text: string }> = [
  { mode: "off", text: "Peakhour writes nothing for this channel by itself. Only a teammate’s post can arrive here." },
  { mode: "ask", text: "What Peakhour writes waits on this page. Nothing goes out without your OK." },
  { mode: "self", text: "Goes straight to Calendar as Scheduled and never shows here. You can stop it until it goes out. Owners and admins only." },
];

/**
 * "Automatic writing" folded away under the tiles: a one-line summary per mode, what each mode means, and a link to where it is changed.
 * The modes come from the api's per-channel answer; before that ships, or when it can't be read, the summary names no mode and says where to choose. Never an error.
 */
export function AutoWritePanel() {
  const channels = useAutoWriteChannels().data?.channels;
  return (
    <details className="group rounded-lg border bg-card px-3.5 py-2.5 text-sm">
      <summary className="cursor-pointer font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Automatic writing: <span className="font-normal">{autoWriteSummary(channels)}</span>
      </summary>
      <div className="flex flex-col gap-3 pt-3">
        <dl className="grid gap-2.5 text-[0.8125rem] sm:grid-cols-3">
          {MEANS.map((m) => (
            <div key={m.mode} className="flex flex-col gap-0.5 rounded-lg bg-muted/60 px-2.5 py-2">
              <dt className="font-semibold">{MODE_WORDS[m.mode]}</dt>
              <dd className="m-0 text-muted-foreground">{m.text}</dd>
            </div>
          ))}
        </dl>
        {channels ? (
          <ul className="m-0 grid list-none grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-1 p-0 text-[0.8125rem]">
            {channels.filter((c) => (c.connected || c.connectionUnknown) && c.mode in MODE_WORDS).map((c) => (
              <li key={c.channel} className="col-span-2 grid grid-cols-subgrid">
                <span className="text-muted-foreground">{c.name}</span>
                <span>{MODE_WORDS[c.mode]}{c.connectionUnknown ? <span className="block text-micro text-muted-foreground">{CONNECTION_UNKNOWN_WORDS}</span> : null}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div><Button asChild size="sm" variant="outline"><Link href={AUTONOMY}>Change in Settings › Autonomy</Link></Button></div>
      </div>
    </details>
  );
}
