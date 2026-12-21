"use client";

import Link from "next/link";
import { ErrorState } from "@/components/console/page-states";
import { useKbEntryCount } from "@/hooks/use-kb-lists";
import { useKbEntries, useKbPolicies } from "@/hooks/use-knowledge-base";
import { policyLabel, policyStatus, policyStatusLine, type PolicyRow, type PolicyType } from "@/lib/policy-builder";
import { answersCountLine, excerptOf } from "@/lib/assistant-tabs";

const ACTIVE: { source: ""; status: "active"; q: string } = { source: "", status: "active", q: "" };

/** "What it knows" on Commerce › Shopper assistant: each policy, whether it is live, and the start of what it says; the count of answers in the knowledge base. */
export function PoliciesCard() {
  const q = useKbPolicies();
  const entries = useKbEntries(ACTIVE);
  const count = useKbEntryCount();
  const text = new Map((entries.data?.entries ?? []).map((e) => [e.id, e.content] as const));
  const said = (rows: PolicyRow[] | undefined): string | null => {
    const id = rows?.find((r) => r.status === "active")?.activeEntryId;
    return id && text.has(id) ? excerptOf(text.get(id) ?? "") : null;
  };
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
                <span className="text-micro text-muted-foreground">{status === "live" ? (said(rows) ?? policyStatusLine(status)) : policyStatusLine(status)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
