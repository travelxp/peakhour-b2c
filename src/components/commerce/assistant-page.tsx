"use client";

import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { CommerceAssistantPreview } from "@/components/commerce/assistant-preview";
import { Tile, TileGrid } from "@/components/console/tile";
import { TabsStrip, activeTabKey, type TabItem } from "@/components/console/tabs-strip";
import { useKbRequests, useKbSuggestions } from "@/hooks/use-kb-lists";

// The policies list is a side panel that needs its own query and the policy builder, so it loads after the page paints.
const PoliciesCard = dynamic(() => import("@/components/commerce/policies-card").then((m) => m.PoliciesCard), { ssr: false });
// The Answers and Questions tabs open on demand, so their editors load only then.
const AnswersTab = dynamic(() => import("@/components/commerce/knowledge-base").then((m) => m.AnswersTab), { ssr: false });
const UnansweredTab = dynamic(() => import("@/components/commerce/knowledge-base").then((m) => m.UnansweredTab), { ssr: false });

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
