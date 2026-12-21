"use client";

import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { CommerceAssistantPreview } from "@/components/commerce/assistant-preview";
import { Tile, TileGrid } from "@/components/console/tile";
import { TabsStrip, activeTabKey, type TabItem } from "@/components/console/tabs-strip";
import { useWindow } from "@/components/console/window-picker";
import { useAssistantOutcomes } from "@/hooks/use-commerce-console";
import { assistantWindow, outcomeDelta, type OutcomeFigure } from "@/lib/api/commerce-console";
import { OUTCOME_LABELS, OUTCOME_SOURCE, ASSISTANT_CHATS_HREF, ASSISTANT_HANDED_HREF, ASSISTANT_CONFIRM_HREF } from "@/lib/assistant-outcomes";
import { useKbRequests, useKbSuggestions } from "@/hooks/use-kb-lists";

// The policies list is a side panel that needs its own query and the policy builder, so it loads after the page paints.
const AssistantWhereCard = dynamic(() => import("@/components/commerce/assistant-where").then((m) => m.AssistantWhereCard), { ssr: false });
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
  const w = useWindow();
  const aw = assistantWindow(w);
  const outcomes = useAssistantOutcomes(aw.days);
  // the days the api ANSWERED (an older api reads 28 when asked for 30): the label says those, and the caveat says why they differ from the page's window
  const answered = outcomes.data?.window?.days ?? aw.days;
  const win = `last ${answered} days`;
  const note = answered !== aw.days ? ` · the api answered ${answered} days, not the ${aw.days} on this page` : aw.follows ? "" : ` · the assistant reads 7 or 30 days, so this shows ${win}`;
  const figure = (f: OutcomeFigure | undefined, label: string, definition: string, href?: string) => {
    const base = { label, href };
    if (outcomes.isPending) return <Tile {...base} na="Loading" />;
    if (outcomes.isError || !f) return <Tile {...base} na="Couldn't read this" />;
    if (f.value === null) return <Tile {...base} na={f.reason ?? "Not counted for this store yet"} />;
    return <Tile {...base} value={String(f.value)} delta={aw.follows && answered === aw.days ? outcomeDelta(f, w.compareLabel) : undefined} source={`${definition} · ${win}${note}`} />;
  };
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
        {figure(outcomes.data?.answered, OUTCOME_LABELS.answered, OUTCOME_SOURCE.answered, ASSISTANT_CHATS_HREF)}
        {figure(outcomes.data?.handedToTeam, OUTCOME_LABELS.handedToTeam, OUTCOME_SOURCE.handedToTeam, ASSISTANT_HANDED_HREF)}
        {figure(outcomes.data?.leftToConfirm, OUTCOME_LABELS.leftToConfirm, OUTCOME_SOURCE.leftToConfirm, ASSISTANT_CONFIRM_HREF)}
      </TileGrid>
      {active === "answers" ? (
        <AnswersTab />
      ) : active === "questions" ? (
        <UnansweredTab />
      ) : (
        <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <CommerceAssistantPreview />
          <div className="flex flex-col gap-3.5">
            <AssistantWhereCard />
            <PoliciesCard />
          </div>
        </div>
      )}
    </>
  );
}
