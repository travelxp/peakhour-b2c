"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { CommerceAssistantPreview } from "@/components/commerce/assistant-preview";
import { AnswersTab, UnansweredTab } from "@/components/commerce/knowledge-base";
import { ErrorState, Tile, TileGrid, TabsStrip, activeTabKey, type TabItem } from "@/components/console";
import { useKbPolicies, useKbRequests, useKbSuggestions } from "@/hooks/use-knowledge-base";
import { policyLabel, policyStatus, policyStatusLine, type PolicyType } from "@/lib/policy-builder";

/**
 * Commerce › Shopper assistant (T4): one page with Try it, Answers and Questions it couldn't answer, the tab kept in the address
 * (`?tab=answers`, `?tab=questions`; the old Knowledge base address lands on Answers).
 */
export function AssistantPage() {
  return (
    <CommerceGate name="Shopper assistant">
      <AssistantBody />
    </CommerceGate>
  );
}

function AssistantBody() {
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const suggestions = useKbSuggestions();
  const requests = useKbRequests();
  const toApprove = suggestions.data?.suggestions.length;
  const open = requests.data ? requests.data.requests.filter((r) => r.status === "open").length : undefined;

  const tabs: TabItem[] = [
    { key: "try", label: "Try it" },
    { key: "answers", label: "Answers", count: toApprove === undefined ? (suggestions.isError ? "?" : undefined) : toApprove > 0 ? `${toApprove} to approve` : undefined },
    { key: "questions", label: "Questions it couldn't answer", count: open === undefined ? (requests.isError ? "?" : undefined) : open },
  ];
  const active = activeTabKey(tabs, pathname, params?.get("tab") ?? null);

  return (
    <>
      <TabsStrip tabs={tabs} pinnedTitle="Shopper assistant" label="Shopper assistant sections" />
      <TileGrid>
        <Tile label="Questions answered" na="Not counted yet: the assistant doesn't report how many it answered" />
        <Tile label="Handed to your team" na="Not counted yet: handovers to the Inbox aren't counted here" href="/dashboard/inbox" />
        <Tile
          label="Couldn't answer"
          value={open === undefined ? undefined : String(open)}
          na={open === undefined ? (requests.isError ? "Couldn't read the questions" : "Loading") : undefined}
          source="add an answer so it can next time"
          href="/dashboard/commerce/assistant?tab=questions"
        />
      </TileGrid>
      {active === "answers" ? (
        <AnswersTab />
      ) : active === "questions" ? (
        <UnansweredTab />
      ) : (
        <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <CommerceAssistantPreview />
          <PoliciesCard />
        </div>
      )}
    </>
  );
}

function PoliciesCard() {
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
