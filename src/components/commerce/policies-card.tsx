"use client";

import Link from "next/link";
import { ErrorState } from "@/components/console/page-states";
import { useKbEntryCount } from "@/hooks/use-kb-lists";
import { useKbEntry, useKbPolicies } from "@/hooks/use-knowledge-base";
import { marketsLine, policyLabel, policyStatus, policyStatusLine, type PolicyRow, type PolicyType } from "@/lib/policy-builder";
import { answersCountLine, excerptOf, pickPolicyRow } from "@/lib/assistant-tabs";

/** "What it knows" on Commerce › Shopper assistant: each policy, whether it is live, and the start of what it says; the count of answers in the knowledge base. */
export function PoliciesCard() {
  const q = useKbPolicies();
  const count = useKbEntryCount();
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">What it knows</h2>
        <span className="ml-auto text-micro text-muted-foreground">
          <Link href="/dashboard/commerce/assistant?tab=knowledge" className="text-foreground underline underline-offset-2">Edit policies</Link>
          {count.data !== undefined ? ` \u00b7 ${answersCountLine(count.data)}` : ""}
        </span>
      </div>
      {q.isPending ? (
        <p className="text-sm text-muted-foreground">Loading your policies</p>
      ) : q.isError || !q.data ? (
        <ErrorState what="your policies" onRetry={() => void q.refetch()} />
      ) : (
        <ul className="flex flex-col">
          {(Object.keys(q.data.policies) as PolicyType[]).map((type) => {
            const rows = q.data.policies[type];
            const status = policyStatus(rows);
            return (
              <li key={type} className="flex flex-col gap-px border-t py-2 text-sm first:border-t-0">
                <b className="font-semibold">{policyLabel(type)}</b>
                {status === "live" ? <PolicyWords rows={rows} fallback={policyStatusLine(status)} /> : <span className="text-micro text-muted-foreground">{policyStatusLine(status)}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * The start of what a live policy says: the active entry of its first active row (the every-market one first), read BY ID, so it never depends on the list's first page.
 * ★A row for a few markets names them ("For GB, IN"): an excerpt that applies to some countries must not read as the store's rule for all.
 */
function PolicyWords({ rows, fallback }: { rows: PolicyRow[] | undefined; fallback: string }) {
  const row = pickPolicyRow(rows);
  const entry = useKbEntry(row?.activeEntryId ?? null);
  const words = entry.data?.entry.content;
  if (!words) return <span className="text-micro text-muted-foreground">{fallback}</span>;
  return (
    <span className="text-micro text-muted-foreground">
      {row && row.markets.length > 0 && <b className="font-medium text-foreground">{marketsLine(row.markets)}: </b>}
      {excerptOf(words)}
    </span>
  );
}
