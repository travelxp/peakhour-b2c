import { AlertTriangle, Check } from "lucide-react";
import { MediaImage } from "@/components/shared/media-image";
import type { NeedsOkChannel } from "@/hooks/use-needs-ok";

/** Beside a channel's preview: every picture or video attached to this version, and what was checked before it reached the person. */
export function PreviewSide({ c }: { c: NeedsOkChannel }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <section className="flex flex-col gap-2" aria-label="Attached media">
        <h4 className="text-[0.8125rem] font-semibold">Attached media · {c.media.length}</h4>
        {c.media.length === 0 ? (
          <p className="text-micro text-muted-foreground">No picture or video. It goes out as words.</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(58px,1fr))] gap-1.5">
            {c.media.map((m, i) => (
              <li key={`${m.url}:${i}`} className="aspect-square overflow-hidden rounded-md bg-muted">
                {m.kind === "video" ? (
                  <video src={m.url} preload="metadata" muted playsInline aria-label={m.alt ?? `Video ${i + 1}`} className="size-full object-cover" />
                ) : (
                  <MediaImage src={m.url} alt={m.alt ?? `Photo ${i + 1} of ${c.media.length}`} width={116} height={116} className="size-full object-cover" />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2" aria-label="Checked before it reached you">
        <h4 className="text-[0.8125rem] font-semibold">Checked before it reached you</h4>
        {c.checks.length === 0 ? (
          <p className="text-micro text-muted-foreground">Nothing was checked for this one.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[0.8125rem]">
            {c.checks.map((k, i) => (
              <li key={i} className="flex items-start gap-1.5">
                {k.ok ? <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success-on-tint" /> : <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-destructive-on-tint" />}
                <span><span className="sr-only">{k.ok ? "Passed: " : "Needs a look: "}</span>{k.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
