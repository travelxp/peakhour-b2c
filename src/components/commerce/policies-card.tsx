"use client";

import Link from "next/link";
import { ErrorState } from "@/components/console/page-states";
import { useKbPolicies } from "@/hooks/use-knowledge-base";
import { policyLabel, policyStatus, policyStatusLine, type PolicyType } from "@/lib/policy-builder";

/** The "Policies it uses" side panel on Commerce › Shopper assistant. */
export function PoliciesCard() {
  const q = useKbPolicies();
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Policies it uses</h2>
        <Link href="/dashboard/commerce/assistant?tab=answers" className="ml-auto text-sm underline-offset-2 hover:underline">Edit</Link>
      </div>
      {q.isPending ? (
        <p className="text-sm text-muted-foreground">Loading your policies</p>
      ) : q.isError || !q.data ? (
        <ErrorState what="your policies" onRetry={() => void q.refetch()} />
      ) : (
        <ul className="flex flex-col">
          {(Object.keys(q.data.policies) as PolicyType[]).map((type) => (
            <li key={type} className="flex flex-col gap-px border-t py-2 text-sm first:border-t-0">
              <b className="font-semibold">{policyLabel(type)}</b>
              <span className="text-micro text-muted-foreground">{policyStatusLine(policyStatus(q.data.policies[type]))}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
