import Link from "next/link";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import type { WorkLogSummaryRowWire } from "@/lib/api/console-home";

/**
 * What Peakhour did: only finished work Peakhour did itself (the api filters by author; posts your team wrote and chats your team answered are in Results).
 * Each item links to its result: the newest item behind the row when the api names one, else the row's own page.
 */
export function DidCard({ rows, status, onRetry, windowWord, note, className }: { rows: WorkLogSummaryRowWire[]; status: "ok" | "error" | "loading"; onRetry: () => void; windowWord: string; note?: string; className?: string }) {
  return (
    <section data-slot="did-card" aria-label="What Peakhour did" className={`flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5 ${className ?? ""}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">What Peakhour did</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          {windowWord} ·{" "}
          <Link href="/dashboard/activity" className="text-state-info-on-tint hover:underline">
            See all
          </Link>
        </span>
      </div>
      {status === "loading" ? (
        <LoadingState shape="list" label="Loading what Peakhour did" className="[&>div]:border-0 [&>div]:p-0" />
      ) : status === "error" ? (
        <ErrorState what="what Peakhour did" onRetry={onRetry} />
      ) : rows.length === 0 ? (
        // when a source could not be read, an empty list is not "nothing happened"
        <p className="text-sm text-muted-foreground">{note ? "We could not read everything just now, so nothing is shown yet." : "Peakhour has not finished anything on its own in this window yet."}</p>
      ) : (
        <div className="grid gap-x-[18px] gap-y-1 [grid-template-columns:repeat(auto-fit,minmax(215px,1fr))]">
          {rows.map((r, i) => (
            <div key={`${i}-${r.id}`} className="flex min-w-0 flex-col gap-px py-1 text-sm">
              <b className="font-semibold">{r.title}</b>
              {r.latest ? (
                <span className="truncate text-micro text-muted-foreground">
                  Latest:{" "}
                  <Link href={r.latest.href} className="text-state-info-on-tint hover:underline" aria-label={`Open the latest: ${r.latest.title}`}>
                    {r.latest.title}
                  </Link>
                </span>
              ) : null}
              {r.href ? (
                <Link href={r.href} className="self-start text-micro text-state-info-on-tint hover:underline">
                  {r.linkLabel ?? "Open"}
                  <span className="sr-only">: {r.title}</span>
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {note ? <p className="text-micro text-muted-foreground">{note}</p> : null}
    </section>
  );
}
